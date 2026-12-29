// Mishy Days - mobile-safe speech recognition controller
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
  const START_WATCHDOG_MS = 2800;
  const STOP_WATCHDOG_MS = 1200;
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
      SpeechRecognition: SpeechRecognition
    };
  }

  function keyboardHint(env) {
    env = env || {};
    if (env.isIOS && env.isStandalone) {
      return 'Tap to talk isn’t available in the Home Screen app on this iPhone. Open Mishy Days in Safari, or tap the box below and use the microphone key on your keyboard.';
    }
    if (env.isIOS && (env.isIOSNonSafariBrowser || env.isInAppBrowser || !env.isIOSSafari)) {
      return 'On iPhone, Tap to talk works in Safari. Open this page in Safari, or tap the box below and use the microphone key on your keyboard.';
    }
    if (env.isInAppBrowser) {
      return 'This in-app browser blocks the microphone. Open Mishy Days in Chrome or Safari, or tap the box below and use the microphone key on your keyboard.';
    }
    if (env.isIOS) {
      return 'Voice typing needs Safari on an updated iPhone. You can also tap the box below and use the microphone key on your keyboard.';
    }
    if (env.isAndroid) {
      return 'This browser doesn’t support Tap to talk. Use Chrome, or tap the box below and use the microphone key on your keyboard.';
    }
    return 'This browser doesn’t support Tap to talk. Please use Chrome or Safari, or type your event below. You can also use the microphone key on your keyboard.';
  }

  function shouldOfferImmediateFallback(env) {
    env = env || {};
    if (!env.hasSpeechRecognition) return true;
    if (env.isSecureContext === false) return true;
    // iOS Chrome / Firefox / Edge and most in-app WKWebViews expose the constructor
    // but speech recognition never actually starts.
    if (env.isIOS && (env.isIOSNonSafariBrowser || env.isInAppBrowser)) return true;
    return false;
  }

  function friendlyError(code, env, lang) {
    env = env || {};
    if (code === 'not-allowed') {
      return 'Microphone access was blocked. Allow the microphone for this site, or tap the box below and use the keyboard microphone.';
    }
    if (code === 'service-not-allowed') {
      if (env.isIOS || env.isInAppBrowser || env.isStandalone) return keyboardHint(env);
      return 'Speech recognition is blocked in this browser. Please use Chrome, or tap the box below and use the keyboard microphone.';
    }
    if (code === 'language-not-supported') {
      return 'This phone doesn’t support ' + langLabel(lang) + ' for voice. Switching language — tap the microphone again.';
    }
    if (code === 'no-speech') {
      return 'I didn’t hear anything. Tap the microphone and try again.';
    }
    if (code === 'audio-capture') {
      return 'I couldn’t reach the microphone. Check that no other app is using it, or type your event below.';
    }
    if (code === 'network') {
      return 'Voice needs an internet connection. Please try again, or type your event below.';
    }
    if (code === 'aborted') {
      return '';
    }
    if (code === 'start-failed' || code === 'watchdog') {
      return 'Voice didn’t start. Tap the microphone again, or tap the box below and use the keyboard microphone.';
    }
    if (code === 'unsupported') {
      return keyboardHint(env);
    }
    return 'Voice had a problem. You can tap the microphone again, or type your event below.';
  }

  function createController(options) {
    options = options || {};
    const SpeechRecognition = options.SpeechRecognition || null;
    const getLang = options.getLang || function () { return DEFAULT_LANG; };
    const env = options.env || {};
    const schedule = options.setTimeout || setTimeout;
    const cancel = options.clearTimeout || clearTimeout;
    const startWatchdogMs = options.startWatchdogMs == null ? START_WATCHDOG_MS : options.startWatchdogMs;
    const stopWatchdogMs = options.stopWatchdogMs == null ? STOP_WATCHDOG_MS : options.stopWatchdogMs;
    const placeholder = options.placeholder || PLACEHOLDER;

    let rec = null;
    let phase = 'idle'; // idle | starting | listening | stopping
    let finalText = '';
    let interimText = '';
    let wantStop = false;
    let lastError = '';
    let activeLang = null;
    let preferredLang = null;
    let startTimer = null;
    let stopTimer = null;
    let sessionId = 0;
    let startedSync = false;

    function emit(name, payload) {
      const fn = options[name];
      if (typeof fn === 'function') fn(payload);
    }

    function clearTimers() {
      if (startTimer != null) { cancel(startTimer); startTimer = null; }
      if (stopTimer != null) { cancel(stopTimer); stopTimer = null; }
    }

    function transcriptNow() {
      return (finalText + ' ' + interimText).trim();
    }

    function setPhase(next) {
      phase = next;
      emit('onState', {
        phase: phase,
        listening: phase === 'starting' || phase === 'listening' || phase === 'stopping',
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

    function abortCurrent() {
      const current = rec;
      rec = null;
      if (!current) return;
      detach(current);
      try { current.abort(); } catch (e) {
        try { current.stop(); } catch (e2) {}
      }
    }

    function finishSession(fromError) {
      clearTimers();
      sessionId += 1;
      const text = transcriptNow();
      const stoppedByUser = wantStop;
      wantStop = false;
      rec = null;
      setPhase('idle');
      emit('onTranscript', { text: text || placeholder, interim: false, placeholder: !text });
      if (text) emit('onFinal', text);
      else if (!fromError && !stoppedByUser && !lastError) {
        emit('onNote', 'I didn’t catch that. Tap the microphone and try again, or type below.');
        resetIdleTranscript();
      } else if (!text) {
        resetIdleTranscript();
      }
      lastError = '';
    }

    function failStart(code, err) {
      clearTimers();
      sessionId += 1;
      lastError = code || 'start-failed';
      abortCurrent();
      setPhase('idle');
      const message = friendlyError(lastError, env, activeLang || getLang());
      if (message) emit('onNote', message);
      emit('onNeedKeyboard', { reason: lastError, error: err || null });
      resetIdleTranscript();
    }

    function armStartWatchdog(id) {
      if (startTimer != null) cancel(startTimer);
      startTimer = schedule(function () {
        startTimer = null;
        if (id !== sessionId) return;
        if (phase === 'starting') failStart('watchdog');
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
        }
      };
      instance.onspeechstart = function () {
        if (id !== sessionId) return;
        if (phase === 'starting') setPhase('listening');
      };
      instance.onresult = function (event) {
        if (id !== sessionId) return;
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
        const message = friendlyError(code, env, activeLang || getLang());
        if (message) emit('onNote', message);
        if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture') {
          emit('onNeedKeyboard', { reason: code });
        }
      };
      instance.onend = function () {
        if (id !== sessionId) return;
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
      if (!SpeechRecognition || shouldOfferImmediateFallback(env)) {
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
      finalText = '';
      interimText = '';
      wantStop = false;
      lastError = '';
      setPhase('starting');
      emit('onNote', '');
      emit('onTranscript', { text: 'Starting microphone…', interim: true, placeholder: false });

      let instance;
      try {
        instance = new SpeechRecognition();
      } catch (e) {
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
            failStart('start-failed', e3);
            return false;
          }
        } else {
          failStart('start-failed', e);
          return false;
        }
      }

      armStartWatchdog(id);
      return true;
    }

    function stopRecognition() {
      if (phase === 'idle') return;
      wantStop = true;
      setPhase('stopping');
      const id = sessionId;
      if (rec) {
        try { rec.stop(); } catch (e) {
          try { rec.abort(); } catch (e2) {}
        }
      }
      armStopWatchdog(id);
    }

    function handleTap() {
      if (phase === 'listening' || phase === 'starting' || phase === 'stopping') {
        stopRecognition();
        return { action: 'stop', startedSync: false };
      }
      if (shouldOfferImmediateFallback(env)) {
        const message = keyboardHint(env);
        emit('onNote', message);
        emit('onNeedKeyboard', { reason: 'unsupported' });
        emit('onTranscript', { text: placeholder, interim: false, placeholder: true });
        setPhase('idle');
        return { action: 'fallback', startedSync: false };
      }
      const ok = startRecognition();
      return { action: ok ? 'start' : 'error', startedSync: startedSync };
    }

    function setPreferredLang(lang) {
      preferredLang = lang || DEFAULT_LANG;
      activeLang = preferredLang;
    }

    return {
      handleTap: handleTap,
      start: startRecognition,
      stop: stopRecognition,
      setPreferredLang: setPreferredLang,
      getState: function () {
        return {
          phase: phase,
          listening: phase === 'starting' || phase === 'listening' || phase === 'stopping',
          lang: activeLang || getLang() || DEFAULT_LANG,
          preferredLang: preferredLang || getLang() || DEFAULT_LANG,
          finalText: finalText,
          interimText: interimText,
          lastError: lastError,
          startedSync: startedSync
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
    readEnvironment: readEnvironment,
    keyboardHint: keyboardHint,
    shouldOfferImmediateFallback: shouldOfferImmediateFallback,
    friendlyError: friendlyError,
    createController: createController
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MishyVoice = api;
})(typeof window !== 'undefined' ? window : globalThis);
