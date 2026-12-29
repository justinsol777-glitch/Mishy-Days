// Mishy Days - microphone capture and transcription controller
(function (root) {
  'use strict';

  const DEFAULT_LANG = 'en-ZA';
  const LANG_LABELS = {
    'en-ZA': 'English (South Africa)',
    'en-GB': 'English (UK)',
    'en-US': 'English (US)',
    'af-ZA': 'Afrikaans'
  };
  const LANG_FALLBACKS = {
    'en-ZA': ['en-ZA', 'en-GB', 'en-US'],
    'en-GB': ['en-GB', 'en-US', 'en-ZA'],
    'en-US': ['en-US', 'en-GB', 'en-ZA'],
    'af-ZA': ['af-ZA', 'en-ZA', 'en-GB', 'en-US']
  };
  const START_WATCHDOG_MS = 15000;
  const STOP_WATCHDOG_MS = 1800;
  const MAX_RECORD_MS = 20000;
  const PLACEHOLDER = 'For example: “On the 26th is Boxing Day golf”';

  function langLabel(lang) {
    return LANG_LABELS[lang] || lang || DEFAULT_LANG;
  }

  function fallbackChain(lang) {
    const key = LANG_FALLBACKS[lang] ? lang : DEFAULT_LANG;
    return LANG_FALLBACKS[key].slice();
  }

  function nextFallbackLang(current, preferred) {
    const chain = fallbackChain(preferred || current || DEFAULT_LANG);
    const idx = chain.indexOf(current);
    if (idx >= 0) return idx < chain.length - 1 ? chain[idx + 1] : null;
    if (current !== 'en-GB' && chain.indexOf('en-GB') >= 0) return 'en-GB';
    if (current !== 'en-US') return 'en-US';
    return null;
  }

  function isIOS(ua, platform, maxTouchPoints) {
    ua = ua || '';
    if (/iPhone|iPad|iPod/i.test(ua)) return true;
    return platform === 'MacIntel' && (maxTouchPoints || 0) > 1;
  }

  function isAndroid(ua) {
    return /Android/i.test(ua || '');
  }

  function isIOSNonSafariBrowser(ua) {
    return /CriOS|FxiOS|EdgiOS|OPiOS|OPT\//i.test(ua || '');
  }

  function isInAppBrowser(ua) {
    ua = ua || '';
    return /FBAN|FBAV|FB_IAB|Instagram|Line\/|WhatsApp|Twitter|MicroMessenger|GSA\/|Snapchat|Pinterest|TikTok|BytedanceWebview|; wv\)/i.test(ua);
  }

  function isIOSSafari(ua, platform, maxTouchPoints) {
    if (!isIOS(ua, platform, maxTouchPoints)) return false;
    if (isIOSNonSafariBrowser(ua) || isInAppBrowser(ua)) return false;
    return /Safari/i.test(ua || '') || /AppleWebKit/i.test(ua || '');
  }

  function isStandaloneDisplay(nav, media) {
    if (nav && nav.standalone === true) return true;
    try {
      if (media && typeof media.matchMedia === 'function') {
        return media.matchMedia('(display-mode: standalone)').matches
          || media.matchMedia('(display-mode: fullscreen)').matches
          || media.matchMedia('(display-mode: minimal-ui)').matches;
      }
    } catch (e) {}
    return false;
  }

  function getSpeechRecognitionCtor(win) {
    if (!win) return null;
    return win.SpeechRecognition || win.webkitSpeechRecognition || null;
  }

  function getUserMediaFn(win) {
    const nav = win && win.navigator;
    if (!nav) return null;
    if (nav.mediaDevices && typeof nav.mediaDevices.getUserMedia === 'function') {
      return nav.mediaDevices.getUserMedia.bind(nav.mediaDevices);
    }
    const legacy = nav.getUserMedia || nav.webkitGetUserMedia || nav.mozGetUserMedia;
    if (typeof legacy !== 'function') return null;
    return function (constraints) {
      return new Promise(function (resolve, reject) {
        legacy.call(nav, constraints, resolve, reject);
      });
    };
  }

  function readEnvironment(win) {
    win = win || (typeof window !== 'undefined' ? window : {});
    const nav = win.navigator || {};
    const ua = nav.userAgent || '';
    const ios = isIOS(ua, nav.platform, nav.maxTouchPoints);
    const android = isAndroid(ua);
    const inApp = isInAppBrowser(ua);
    const iosOtherBrowser = ios && isIOSNonSafariBrowser(ua);
    const standalone = isStandaloneDisplay(nav, win);
    const SpeechRecognition = getSpeechRecognitionCtor(win);
    const getUserMedia = getUserMediaFn(win);
    const MediaRecorderCtor = win.MediaRecorder || null;
    return {
      userAgent: ua,
      isIOS: ios,
      isAndroid: android,
      isIOSSafari: isIOSSafari(ua, nav.platform, nav.maxTouchPoints),
      isIOSNonSafariBrowser: iosOtherBrowser,
      isInAppBrowser: inApp,
      isStandalone: standalone,
      isSecureContext: win.isSecureContext !== false,
      hasSpeechRecognition: Boolean(SpeechRecognition),
      hasGetUserMedia: Boolean(getUserMedia),
      hasMediaRecorder: Boolean(MediaRecorderCtor),
      canRecord: Boolean(getUserMedia) && win.isSecureContext !== false,
      SpeechRecognition: SpeechRecognition,
      getUserMedia: getUserMedia,
      MediaRecorder: MediaRecorderCtor
    };
  }

  function canUseSpeechRecognition(env) {
    env = env || {};
    if (!env.hasSpeechRecognition) return false;
    if (env.isSecureContext === false) return false;
    // iOS Chrome / Firefox / Edge and in-app WKWebViews expose the constructor
    // even though the recognizer never starts. Those browsers can still record.
    if (env.isIOS && (env.isIOSNonSafariBrowser || env.isInAppBrowser)) return false;
    return true;
  }

  function canUseRecorder(env) {
    env = env || {};
    return Boolean(env.canRecord || env.hasGetUserMedia) && env.isSecureContext !== false;
  }

  function keyboardHint(env) {
    env = env || {};
    if (env.isIOS) {
      return 'The microphone could not start in this browser. You can type the event below, or use the microphone key on your keyboard.';
    }
    if (env.isAndroid) {
      return 'The microphone could not start. You can type the event below, or use the microphone key on your keyboard.';
    }
    return 'The microphone could not start. Please type your event below.';
  }

  function shouldOfferImmediateFallback(env) {
    env = env || {};
    if (env.isSecureContext === false) return true;
    if (canUseSpeechRecognition(env) || canUseRecorder(env)) return false;
    return true;
  }

  function friendlyError(code, env, lang) {
    env = env || {};
    if (code === 'not-allowed') {
      return 'Microphone access was blocked. Allow the microphone for this site, then tap the microphone again.';
    }
    if (code === 'service-not-allowed') {
      if (canUseRecorder(env)) return 'Tap the microphone again and speak. Mishy Days will write down what you say.';
      return keyboardHint(env);
    }
    if (code === 'language-not-supported') {
      return 'This phone doesn’t support ' + langLabel(lang) + ' for voice. Switching language — tap the microphone again.';
    }
    if (code === 'no-speech') {
      return 'I didn’t hear anything. Tap the microphone and try again.';
    }
    if (code === 'audio-capture') {
      if (canUseRecorder(env)) return 'Tap the microphone again and speak. Mishy Days will write down what you say.';
      return 'I couldn’t reach the microphone. Check that no other app is using it, or type your event below.';
    }
    if (code === 'network') {
      if (canUseRecorder(env)) return 'Tap the microphone again and speak. Mishy Days will write down what you say.';
      return 'Voice needs an internet connection. Please try again, or type your event below.';
    }
    if (code === 'aborted') {
      return '';
    }
    if (code === 'start-failed' || code === 'watchdog') {
      if (canUseRecorder(env)) return 'Tap the microphone again and speak. Mishy Days will write down what you say.';
      return 'Voice didn’t start. Tap the microphone again, or type your event below.';
    }
    if (code === 'unsupported') {
      return keyboardHint(env);
    }
    if (code === 'transcribe-failed') {
      return 'I heard you, but I couldn’t write the words down. Tap the microphone and try again, or type below.';
    }
    return 'Voice had a problem. You can tap the microphone again, or type your event below.';
  }

  function pickRecorderMime(MediaRecorderCtor) {
    if (!MediaRecorderCtor || typeof MediaRecorderCtor.isTypeSupported !== 'function') return '';
    const types = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
    for (let i = 0; i < types.length; i++) {
      try {
        if (MediaRecorderCtor.isTypeSupported(types[i])) return types[i];
      } catch (e) {}
    }
    return '';
  }

  function createController(options) {
    options = options || {};
    const SpeechRecognition = options.SpeechRecognition || null;
    const getUserMedia = options.getUserMedia || null;
    const MediaRecorderCtor = options.MediaRecorder || null;
    const transcribeBlob = options.transcribeBlob || null;
    const getLang = options.getLang || function () { return DEFAULT_LANG; };
    const env = options.env || {};
    const schedule = options.setTimeout || setTimeout;
    const cancel = options.clearTimeout || clearTimeout;
    const startWatchdogMs = options.startWatchdogMs == null ? START_WATCHDOG_MS : options.startWatchdogMs;
    const stopWatchdogMs = options.stopWatchdogMs == null ? STOP_WATCHDOG_MS : options.stopWatchdogMs;
    const placeholder = options.placeholder || PLACEHOLDER;
    const maxRecordMs = options.maxRecordMs == null ? MAX_RECORD_MS : options.maxRecordMs;

    let rec = null;
    let mediaStream = null;
    let mediaRecorder = null;
    let recordChunks = [];
    let engine = null; // speech | record
    let phase = 'idle'; // idle | starting | listening | stopping | transcribing
    let finalText = '';
    let interimText = '';
    let wantStop = false;
    let lastError = '';
    let activeLang = null;
    let preferredLang = null;
    let startTimer = null;
    let stopTimer = null;
    let maxRecordTimer = null;
    let sessionId = 0;
    let startedSync = false;
    let forceRecorder = false;
    let speechGotResult = false;

    function emit(name, payload) {
      const fn = options[name];
      if (typeof fn === 'function') fn(payload);
    }

    function recorderAvailable() {
      return Boolean(getUserMedia) && env.isSecureContext !== false;
    }

    function speechAvailable() {
      return Boolean(SpeechRecognition) && canUseSpeechRecognition(Object.assign({}, env, {
        hasSpeechRecognition: Boolean(SpeechRecognition)
      }));
    }

    function clearTimers() {
      if (startTimer != null) { cancel(startTimer); startTimer = null; }
      if (stopTimer != null) { cancel(stopTimer); stopTimer = null; }
      if (maxRecordTimer != null) { cancel(maxRecordTimer); maxRecordTimer = null; }
    }

    function transcriptNow() {
      return (finalText + ' ' + interimText).trim();
    }

    function setPhase(next) {
      phase = next;
      emit('onState', {
        phase: phase,
        listening: phase === 'starting' || phase === 'listening' || phase === 'stopping',
        transcribing: phase === 'transcribing',
        engine: engine,
        lang: activeLang || getLang() || DEFAULT_LANG
      });
    }

    function resetIdleTranscript() {
      if (!transcriptNow()) emit('onTranscript', { text: placeholder, interim: false, placeholder: true });
    }

    function detach(instance) {
      if (!instance) return;
      instance.onstart = null;
      instance.onaudiostart = null;
      instance.onspeechstart = null;
      instance.onresult = null;
      instance.onerror = null;
      instance.onend = null;
    }

    function stopTracks() {
      if (!mediaStream) return;
      try {
        mediaStream.getTracks().forEach(function (track) {
          try { track.stop(); } catch (e) {}
        });
      } catch (e) {}
      mediaStream = null;
    }

    function abortCurrent() {
      const current = rec;
      rec = null;
      if (current) {
        detach(current);
        try { current.abort(); } catch (e) {
          try { current.stop(); } catch (e2) {}
        }
      }
      if (mediaRecorder) {
        try {
          if (mediaRecorder.state !== 'inactive') mediaRecorder.stop();
        } catch (e) {}
        mediaRecorder = null;
      }
      stopTracks();
    }

    function finishSession(fromError) {
      clearTimers();
      sessionId += 1;
      const text = transcriptNow();
      const stoppedByUser = wantStop;
      wantStop = false;
      rec = null;
      engine = null;
      setPhase('idle');
      emit('onTranscript', { text: text || placeholder, interim: false, placeholder: !text });
      if (text) {
        emit('onNote', '');
        emit('onFinal', text);
      } else if (lastError === 'not-allowed' || lastError === 'transcribe-failed') {
        const message = friendlyError(lastError, Object.assign({}, env, {
          canRecord: recorderAvailable(),
          hasGetUserMedia: recorderAvailable()
        }), activeLang || getLang());
        if (message) emit('onNote', message);
        resetIdleTranscript();
      } else if (!fromError && lastError !== 'no-speech') {
        emit('onNote', 'I didn’t catch that. Tap the microphone and try again, or type below.');
        resetIdleTranscript();
      } else {
        if (!lastError) emit('onNote', '');
        resetIdleTranscript();
      }
      lastError = '';
    }

    function failStart(code, err) {
      clearTimers();
      sessionId += 1;
      lastError = code || 'start-failed';
      abortCurrent();
      engine = null;
      setPhase('idle');
      const message = friendlyError(lastError, Object.assign({}, env, {
        canRecord: recorderAvailable(),
        hasGetUserMedia: recorderAvailable()
      }), activeLang || getLang());
      if (message) emit('onNote', message);
      if (!recorderAvailable() || lastError === 'not-allowed' || lastError === 'unsupported') {
        emit('onNeedKeyboard', { reason: lastError, error: err || null });
      }
      resetIdleTranscript();
    }

    function armStartWatchdog(id) {
      if (startTimer != null) cancel(startTimer);
      startTimer = schedule(function () {
        startTimer = null;
        if (id !== sessionId) return;
        if (phase === 'starting') {
          if (engine === 'speech' && recorderAvailable()) {
            forceRecorder = true;
            abortCurrent();
            startRecording();
            return;
          }
          failStart('watchdog');
        }
      }, startWatchdogMs);
    }

    function armStopWatchdog(id) {
      if (stopTimer != null) cancel(stopTimer);
      stopTimer = schedule(function () {
        stopTimer = null;
        if (id !== sessionId) return;
        if (phase === 'stopping' || phase === 'listening' || phase === 'starting') {
          abortCurrent();
          finishSession(false);
        }
      }, stopWatchdogMs);
    }

    function switchToRecorder(reason) {
      forceRecorder = true;
      lastError = reason || lastError;
      abortCurrent();
      if (!recorderAvailable()) {
        failStart(reason || 'unsupported');
        return false;
      }
      emit('onNote', 'Turning on the microphone…');
      return startRecording();
    }

    function bind(instance, id) {
      instance.onstart = function () {
        if (id !== sessionId) return;
        if (startTimer != null) { cancel(startTimer); startTimer = null; }
        setPhase('listening');
        emit('onTranscript', { text: 'Listening…', interim: true, placeholder: false });
        emit('onNote', '');
      };
      instance.onaudiostart = function () {
        if (id !== sessionId) return;
        if (phase === 'starting') {
          if (startTimer != null) { cancel(startTimer); startTimer = null; }
          setPhase('listening');
          emit('onTranscript', { text: 'Listening…', interim: true, placeholder: false });
        }
      };
      instance.onspeechstart = function () {
        if (id !== sessionId) return;
        if (phase === 'starting') setPhase('listening');
      };
      instance.onresult = function (event) {
        if (id !== sessionId) return;
        speechGotResult = true;
        let interim = '';
        const results = event && event.results ? event.results : [];
        const from = event && event.resultIndex ? event.resultIndex : 0;
        for (let i = from; i < results.length; i++) {
          const piece = results[i] && results[i][0] && results[i][0].transcript ? results[i][0].transcript : '';
          if (results[i].isFinal) finalText += piece + ' ';
          else interim += piece;
        }
        interimText = interim;
        const text = transcriptNow() || 'Listening…';
        emit('onTranscript', { text: text, interim: true, placeholder: false });
      };
      instance.onerror = function (event) {
        if (id !== sessionId) return;
        const code = (event && event.error) || 'unknown';
        lastError = code;
        if (code === 'aborted' && wantStop) return;
        if (code === 'language-not-supported') {
          const preferred = preferredLang || getLang() || DEFAULT_LANG;
          const fallback = nextFallbackLang(activeLang || preferred, preferred);
          if (fallback) {
            activeLang = fallback;
            emit('onLangFallback', { from: preferred, to: fallback, recognitionLang: fallback });
            emit('onNote', 'This phone doesn’t support ' + langLabel(preferred) + ' for voice. Switched to ' + langLabel(fallback) + '. Tap the microphone again.');
            return;
          }
        }
        if ((code === 'service-not-allowed' || code === 'audio-capture' || code === 'network') && recorderAvailable() && !speechGotResult) {
          switchToRecorder(code);
          return;
        }
        const message = friendlyError(code, Object.assign({}, env, {
          canRecord: recorderAvailable(),
          hasGetUserMedia: recorderAvailable()
        }), activeLang || getLang());
        if (message) emit('onNote', message);
        if (code === 'not-allowed') {
          emit('onNeedKeyboard', { reason: code });
        }
      };
      instance.onend = function () {
        if (id !== sessionId) return;
        if (engine === 'record') return;
        if (!speechGotResult && recorderAvailable() && (lastError === 'service-not-allowed' || lastError === 'audio-capture' || lastError === 'network')) {
          return;
        }
        finishSession(Boolean(lastError && lastError !== 'aborted' && lastError !== 'no-speech'));
      };
    }

    function configure(instance, lang) {
      instance.lang = lang || DEFAULT_LANG;
      instance.continuous = false;
      instance.interimResults = true;
      instance.maxAlternatives = 1;
    }

    function startRecognition() {
      startedSync = false;
      if (!speechAvailable()) {
        if (recorderAvailable()) return startRecording();
        failStart('unsupported');
        return false;
      }

      preferredLang = getLang() || DEFAULT_LANG;
      if (!activeLang || (preferredLang !== activeLang && fallbackChain(preferredLang).indexOf(activeLang) < 0)) {
        activeLang = preferredLang;
      }

      abortCurrent();
      sessionId += 1;
      const id = sessionId;
      engine = 'speech';
      finalText = '';
      interimText = '';
      wantStop = false;
      lastError = '';
      speechGotResult = false;
      setPhase('starting');
      emit('onNote', '');
      emit('onTranscript', { text: 'Starting microphone…', interim: true, placeholder: false });

      let instance;
      try {
        instance = new SpeechRecognition();
      } catch (e) {
        if (recorderAvailable()) return startRecording();
        failStart('start-failed', e);
        return false;
      }
      rec = instance;
      configure(instance, activeLang);
      bind(instance, id);

      function tryStart() {
        instance.start();
        startedSync = true;
      }

      try {
        tryStart();
      } catch (e) {
        const name = e && (e.name || e.message) || '';
        if (/InvalidStateError/i.test(name) || /already started/i.test(String(e && e.message))) {
          detach(instance);
          try { instance.abort(); } catch (e2) {}
          try {
            instance = new SpeechRecognition();
            rec = instance;
            configure(instance, activeLang);
            bind(instance, id);
            instance.start();
            startedSync = true;
          } catch (e3) {
            if (recorderAvailable()) return startRecording();
            failStart('start-failed', e3);
            return false;
          }
        } else if (recorderAvailable()) {
          return startRecording();
        } else {
          failStart('start-failed', e);
          return false;
        }
      }

      armStartWatchdog(id);
      return true;
    }

    function finishRecording(id, blob) {
      if (id !== sessionId) return;
      if (phase === 'transcribing' || phase === 'idle') return;
      if (stopTimer != null) { cancel(stopTimer); stopTimer = null; }
      stopTracks();
      mediaRecorder = null;
      if (wantStop && (!blob || !blob.size) && !transcriptNow()) {
        finishSession(false);
        return;
      }
      if (!blob || !blob.size) {
        lastError = lastError || 'no-speech';
        finishSession(false);
        return;
      }
      if (typeof transcribeBlob !== 'function') {
        failStart('transcribe-failed');
        return;
      }
      setPhase('transcribing');
      emit('onTranscript', { text: 'Writing down what you said…', interim: true, placeholder: false });
      emit('onNote', '');
      Promise.resolve(transcribeBlob(blob, activeLang || getLang() || DEFAULT_LANG, function (info) {
        if (id !== sessionId) return;
        if (info && info.status === 'progress' && info.progress != null) {
          const pct = Math.max(0, Math.min(100, Math.round(info.progress)));
          emit('onNote', 'Getting voice ready… ' + pct + '%');
        } else if (info && info.status === 'model') {
          emit('onNote', 'Getting voice ready…');
        }
      })).then(function (text) {
        if (id !== sessionId) return;
        finalText = String(text || '').trim();
        interimText = '';
        finishSession(false);
      }).catch(function () {
        if (id !== sessionId) return;
        failStart('transcribe-failed');
      });
    }

    function startRecording() {
      startedSync = false;
      if (!recorderAvailable()) {
        failStart('unsupported');
        return false;
      }

      preferredLang = getLang() || DEFAULT_LANG;
      if (!activeLang) activeLang = preferredLang;

      abortCurrent();
      sessionId += 1;
      const id = sessionId;
      engine = 'record';
      finalText = '';
      interimText = '';
      wantStop = false;
      lastError = '';
      recordChunks = [];
      setPhase('starting');
      emit('onNote', '');
      emit('onTranscript', { text: 'Starting microphone…', interim: true, placeholder: false });

      let gum;
      try {
        gum = getUserMedia({ audio: true });
        startedSync = true;
      } catch (e) {
        failStart('start-failed', e);
        return false;
      }

      Promise.resolve(gum).then(function (stream) {
        if (id !== sessionId) {
          try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
          return;
        }
        mediaStream = stream;
        if (startTimer != null) { cancel(startTimer); startTimer = null; }

        if (!MediaRecorderCtor) {
          failStart('unsupported');
          return;
        }

        let recorder;
        try {
          const mime = pickRecorderMime(MediaRecorderCtor);
          recorder = mime ? new MediaRecorderCtor(stream, { mimeType: mime }) : new MediaRecorderCtor(stream);
        } catch (e) {
          try { recorder = new MediaRecorderCtor(stream); } catch (e2) {
            failStart('start-failed', e2);
            return;
          }
        }
        mediaRecorder = recorder;
        recorder.ondataavailable = function (event) {
          if (id !== sessionId) return;
          if (event && event.data && event.data.size) recordChunks.push(event.data);
        };
        recorder.onerror = function () {
          if (id !== sessionId) return;
          failStart('audio-capture');
        };
        recorder.onstop = function () {
          if (id !== sessionId) return;
          const type = (recorder && recorder.mimeType) || (recordChunks[0] && recordChunks[0].type) || 'audio/webm';
          const blob = new Blob(recordChunks, { type: type });
          recordChunks = [];
          finishRecording(id, blob);
        };
        try {
          recorder.start(250);
        } catch (e) {
          try { recorder.start(); } catch (e2) {
            failStart('start-failed', e2);
            return;
          }
        }
        setPhase('listening');
        emit('onTranscript', { text: 'Listening… speak now', interim: true, placeholder: false });
        emit('onNote', 'Tap Stop when you finish speaking.');
        maxRecordTimer = schedule(function () {
          maxRecordTimer = null;
          if (id !== sessionId) return;
          if (phase === 'listening') stopRecognition();
        }, maxRecordMs);
        if (wantStop) stopRecognition();
      }).catch(function (err) {
        if (id !== sessionId) return;
        const name = (err && (err.name || err.message)) || '';
        if (/NotAllowed|Permission|Security/i.test(name)) failStart('not-allowed', err);
        else failStart('audio-capture', err);
      });

      armStartWatchdog(id);
      return true;
    }

    function stopRecognition() {
      if (phase === 'idle' || phase === 'transcribing') return;
      wantStop = true;
      setPhase('stopping');
      const id = sessionId;
      if (engine === 'record') {
        if (mediaRecorder && mediaRecorder.state !== 'inactive') {
          try { mediaRecorder.stop(); } catch (e) {
            finishRecording(id, new Blob(recordChunks, { type: 'audio/webm' }));
          }
        } else if (!mediaRecorder) {
          // Microphone permission is still pending; finish after the stream arrives.
        } else {
          finishRecording(id, new Blob(recordChunks, { type: 'audio/webm' }));
        }
        if (stopTimer != null) cancel(stopTimer);
        stopTimer = schedule(function () {
          stopTimer = null;
          if (id !== sessionId) return;
          if (phase === 'stopping' || phase === 'listening' || phase === 'starting') {
            finishRecording(id, new Blob(recordChunks, { type: (mediaRecorder && mediaRecorder.mimeType) || 'audio/webm' }));
          }
        }, stopWatchdogMs);
        return;
      }
      if (rec) {
        try { rec.stop(); } catch (e) {
          try { rec.abort(); } catch (e2) {}
        }
      }
      armStopWatchdog(id);
    }

    function chooseEngine() {
      if (forceRecorder && recorderAvailable()) return 'record';
      if (!speechAvailable() && recorderAvailable()) return 'record';
      if (speechAvailable()) return 'speech';
      if (recorderAvailable()) return 'record';
      return 'none';
    }

    function handleTap() {
      if (phase === 'transcribing') {
        return { action: 'busy', startedSync: false };
      }
      if (phase === 'listening' || phase === 'starting' || phase === 'stopping') {
        stopRecognition();
        return { action: 'stop', startedSync: false };
      }
      const next = chooseEngine();
      if (next === 'none') {
        const message = keyboardHint(env);
        emit('onNote', message);
        emit('onNeedKeyboard', { reason: 'unsupported' });
        emit('onTranscript', { text: placeholder, interim: false, placeholder: true });
        setPhase('idle');
        return { action: 'fallback', startedSync: false };
      }
      const ok = next === 'record' ? startRecording() : startRecognition();
      return { action: ok ? (next === 'record' ? 'record' : 'start') : 'error', startedSync: startedSync };
    }

    function setPreferredLang(lang) {
      preferredLang = lang || DEFAULT_LANG;
      activeLang = preferredLang;
    }

    return {
      handleTap: handleTap,
      start: function () {
        return chooseEngine() === 'record' ? startRecording() : startRecognition();
      },
      stop: stopRecognition,
      setPreferredLang: setPreferredLang,
      getState: function () {
        return {
          phase: phase,
          listening: phase === 'starting' || phase === 'listening' || phase === 'stopping',
          transcribing: phase === 'transcribing',
          engine: engine,
          lang: activeLang || getLang() || DEFAULT_LANG,
          preferredLang: preferredLang || getLang() || DEFAULT_LANG,
          finalText: finalText,
          interimText: interimText,
          lastError: lastError,
          startedSync: startedSync,
          forceRecorder: forceRecorder
        };
      }
    };
  }

  const api = {
    DEFAULT_LANG: DEFAULT_LANG,
    PLACEHOLDER: PLACEHOLDER,
    LANG_LABELS: LANG_LABELS,
    LANG_FALLBACKS: LANG_FALLBACKS,
    langLabel: langLabel,
    fallbackChain: fallbackChain,
    nextFallbackLang: nextFallbackLang,
    isIOS: isIOS,
    isAndroid: isAndroid,
    isIOSSafari: isIOSSafari,
    isIOSNonSafariBrowser: isIOSNonSafariBrowser,
    isInAppBrowser: isInAppBrowser,
    isStandaloneDisplay: isStandaloneDisplay,
    getSpeechRecognitionCtor: getSpeechRecognitionCtor,
    getUserMediaFn: getUserMediaFn,
    readEnvironment: readEnvironment,
    canUseSpeechRecognition: canUseSpeechRecognition,
    canUseRecorder: canUseRecorder,
    keyboardHint: keyboardHint,
    shouldOfferImmediateFallback: shouldOfferImmediateFallback,
    friendlyError: friendlyError,
    pickRecorderMime: pickRecorderMime,
    createController: createController
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MishyVoice = api;
})(typeof window !== 'undefined' ? window : globalThis);
