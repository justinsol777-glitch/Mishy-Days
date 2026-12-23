'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Voice = require('../voice.js');

function fakeTimers() {
  let now = 0;
  let nextId = 1;
  const jobs = new Map();
  return {
    setTimeout(fn, ms) {
      const id = nextId++;
      jobs.set(id, { fn, at: now + (ms || 0) });
      return id;
    },
    clearTimeout(id) { jobs.delete(id); },
    tick(ms) {
      now += ms;
      const due = [...jobs.entries()].filter(([, job]) => job.at <= now).sort((a, b) => a[1].at - b[1].at);
      for (const [id, job] of due) {
        jobs.delete(id);
        job.fn();
      }
    }
  };
}

function FakeRecognition() {
  FakeRecognition.instances.push(this);
  this.started = false;
  this.lang = '';
  this.continuous = true;
  this.interimResults = false;
  this.maxAlternatives = 0;
}
FakeRecognition.instances = [];
FakeRecognition.reset = function () { FakeRecognition.instances = []; };
FakeRecognition.prototype.start = function () {
  if (this.started) {
    const err = new Error('recognition already started');
    err.name = 'InvalidStateError';
    throw err;
  }
  if (FakeRecognition.throwOnStart) {
    const err = FakeRecognition.throwOnStart;
    FakeRecognition.throwOnStart = null;
    throw err;
  }
  this.started = true;
  FakeRecognition.startedSync = true;
};
FakeRecognition.prototype.stop = function () {
  this.stopped = true;
  if (this.onend) this.onend();
};
FakeRecognition.prototype.abort = function () {
  this.aborted = true;
  this.started = false;
  if (this.onend) this.onend();
};

function resultEvent(text, isFinal) {
  return {
    resultIndex: 0,
    results: [{ 0: { transcript: text }, isFinal: Boolean(isFinal), length: 1 }]
  };
}

function makeController(overrides) {
  FakeRecognition.reset();
  FakeRecognition.throwOnStart = null;
  FakeRecognition.startedSync = false;
  const notes = [];
  const transcripts = [];
  const finals = [];
  const states = [];
  const fallbacks = [];
  const keyboard = [];
  const timers = fakeTimers();
  const controller = Voice.createController(Object.assign({
    SpeechRecognition: FakeRecognition,
    env: { hasSpeechRecognition: true, isIOS: false, isAndroid: true, isIOSSafari: false },
    getLang: () => 'en-ZA',
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    startWatchdogMs: 50,
    stopWatchdogMs: 40,
    onNote: (msg) => notes.push(msg),
    onTranscript: (info) => transcripts.push(info),
    onFinal: (text) => finals.push(text),
    onState: (state) => states.push(state),
    onLangFallback: (info) => fallbacks.push(info),
    onNeedKeyboard: (info) => keyboard.push(info)
  }, overrides || {}));
  return { controller, notes, transcripts, finals, states, fallbacks, keyboard, timers };
}

describe('voice environment detection', () => {
  it('detects iPhone Safari separately from Chrome, Firefox, and in-app browsers', () => {
    const safari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
    const chrome = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/129.0.6668.69 Mobile/15E148 Safari/604.1';
    const instagram = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0.0';
    const android = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.6668.70 Mobile Safari/537.36';

    assert.equal(Voice.isIOS(safari), true);
    assert.equal(Voice.isIOSSafari(safari), true);
    assert.equal(Voice.isIOSNonSafariBrowser(chrome), true);
    assert.equal(Voice.isIOSSafari(chrome), false);
    assert.equal(Voice.isInAppBrowser(instagram), true);
    assert.equal(Voice.isAndroid(android), true);
    assert.equal(Voice.isIOS(android), false);
  });

  it('keeps the microphone available when the browser can record, even if SpeechRecognition is missing', () => {
    assert.equal(Voice.shouldOfferImmediateFallback({ hasSpeechRecognition: false }), true);
    assert.equal(Voice.shouldOfferImmediateFallback({ hasSpeechRecognition: false, hasGetUserMedia: true, canRecord: true }), false);
    assert.equal(Voice.shouldOfferImmediateFallback({ hasSpeechRecognition: true, isSecureContext: false }), true);
    assert.equal(Voice.shouldOfferImmediateFallback({ hasSpeechRecognition: true, isIOS: true, isIOSNonSafariBrowser: true, canRecord: true, hasGetUserMedia: true }), false);
    assert.equal(Voice.shouldOfferImmediateFallback({ hasSpeechRecognition: true, isIOS: true, isInAppBrowser: true, canRecord: true, hasGetUserMedia: true }), false);
    assert.equal(Voice.shouldOfferImmediateFallback({ hasSpeechRecognition: true, isIOS: true, isIOSSafari: true, isStandalone: false }), false);
    assert.equal(Voice.shouldOfferImmediateFallback({ hasSpeechRecognition: true, isAndroid: true }), false);
    assert.equal(Voice.canUseSpeechRecognition({ hasSpeechRecognition: true, isIOS: true, isIOSNonSafariBrowser: true }), false);
    assert.equal(Voice.canUseSpeechRecognition({ hasSpeechRecognition: true, isIOS: true, isIOSSafari: true }), true);
  });

  it('keeps typing as the last resort when the microphone cannot start', () => {
    assert.match(Voice.keyboardHint({ isIOS: true, isStandalone: true }), /microphone|type|keyboard/i);
    assert.match(Voice.keyboardHint({ isIOS: true }), /type|keyboard/i);
    assert.match(Voice.keyboardHint({ isAndroid: true }), /microphone|type|keyboard/i);
    assert.doesNotMatch(Voice.keyboardHint({ isIOS: true, isStandalone: true }), /Home Screen app/);
  });
});

describe('voice language fallback', () => {
  it('falls back from South African English to UK then US English', () => {
    assert.deepEqual(Voice.fallbackChain('en-ZA'), ['en-ZA', 'en-GB', 'en-US']);
    assert.equal(Voice.nextFallbackLang('en-ZA', 'en-ZA'), 'en-GB');
    assert.equal(Voice.nextFallbackLang('en-GB', 'en-ZA'), 'en-US');
    assert.equal(Voice.nextFallbackLang('en-US', 'en-ZA'), null);
  });

  it('falls back from Afrikaans to English locales', () => {
    assert.equal(Voice.nextFallbackLang('af-ZA', 'af-ZA'), 'en-ZA');
    assert.equal(Voice.nextFallbackLang('en-ZA', 'af-ZA'), 'en-GB');
  });
});

describe('voice recognition controller', () => {
  it('starts recognition synchronously inside the tap handler with mobile-safe options', () => {
    const { controller } = makeController();
    FakeRecognition.startedSync = false;
    const result = controller.handleTap();
    assert.equal(result.action, 'start');
    assert.equal(result.startedSync, true);
    assert.equal(FakeRecognition.startedSync, true);
    const rec = FakeRecognition.instances[0];
    assert.equal(rec.lang, 'en-ZA');
    assert.equal(rec.continuous, false);
    assert.equal(rec.interimResults, true);
    assert.equal(rec.maxAlternatives, 1);
    rec.onstart();
    assert.equal(controller.getState().listening, true);
  });

  it('collects a final transcript and returns to idle', () => {
    const { controller, finals, transcripts } = makeController();
    controller.handleTap();
    const rec = FakeRecognition.instances[0];
    rec.onstart();
    rec.onresult(resultEvent('Tomorrow at 10am hair appointment', true));
    rec.onend();
    assert.deepEqual(finals, ['Tomorrow at 10am hair appointment']);
    assert.equal(controller.getState().phase, 'idle');
    assert.equal(transcripts.at(-1).text, 'Tomorrow at 10am hair appointment');
  });

  it('recovers from not-allowed without leaving the UI listening', () => {
    const { controller, notes, keyboard } = makeController();
    controller.handleTap();
    const rec = FakeRecognition.instances[0];
    rec.onstart();
    rec.onerror({ error: 'not-allowed' });
    rec.onend();
    assert.equal(controller.getState().listening, false);
    assert.equal(controller.getState().phase, 'idle');
    assert.match(notes.join(' '), /Microphone access was blocked/);
    assert.equal(keyboard[0].reason, 'not-allowed');
  });

  it('recovers from service-not-allowed without leaving the UI listening', () => {
    const { controller, notes } = makeController({
      env: { hasSpeechRecognition: true, isIOS: true, isIOSSafari: true, isStandalone: true }
    });
    controller.handleTap();
    const rec = FakeRecognition.instances[0];
    rec.onerror({ error: 'service-not-allowed' });
    rec.onend();
    assert.equal(controller.getState().phase, 'idle');
    assert.match(notes.join(' '), /microphone|type|keyboard|Tap the microphone/i);
  });

  it('falls back language after language-not-supported and asks for another tap', () => {
    const { controller, notes, fallbacks } = makeController();
    controller.handleTap();
    const rec = FakeRecognition.instances[0];
    rec.onstart();
    rec.onerror({ error: 'language-not-supported' });
    rec.onend();
    assert.equal(controller.getState().phase, 'idle');
    assert.equal(controller.getState().lang, 'en-GB');
    assert.equal(fallbacks[0].to, 'en-GB');
    assert.match(notes.join(' '), /English \(UK\)/);
    assert.match(notes.join(' '), /Tap the microphone again/);

    controller.handleTap();
    assert.equal(FakeRecognition.instances[1].lang, 'en-GB');
  });

  it('shows a clear message for no-speech and silent exits', () => {
    const first = makeController();
    first.controller.handleTap();
    FakeRecognition.instances[0].onstart();
    FakeRecognition.instances[0].onerror({ error: 'no-speech' });
    FakeRecognition.instances[0].onend();
    assert.match(first.notes.join(' '), /didn’t hear anything/);
    assert.equal(first.controller.getState().phase, 'idle');

    const second = makeController();
    second.controller.handleTap();
    FakeRecognition.instances[0].onstart();
    FakeRecognition.instances[0].onend();
    assert.match(second.notes.join(' '), /didn’t catch that/);
    assert.equal(second.controller.getState().listening, false);
  });

  it('ignores aborted when the user tapped Stop', () => {
    const { controller, notes } = makeController();
    controller.handleTap();
    const rec = FakeRecognition.instances[0];
    rec.onstart();
    controller.handleTap();
    rec.onerror({ error: 'aborted' });
    rec.onend();
    assert.equal(controller.getState().phase, 'idle');
    assert.equal(notes.filter(Boolean).some((msg) => /problem|blocked/i.test(msg)), false);
  });

  it('retries with a fresh instance when start throws InvalidStateError', () => {
    const { controller } = makeController();
    const err = new Error('already started');
    err.name = 'InvalidStateError';
    FakeRecognition.throwOnStart = err;
    const result = controller.handleTap();
    assert.equal(result.action, 'start');
    assert.equal(FakeRecognition.instances.length, 2);
    assert.equal(FakeRecognition.instances[1].started, true);
    assert.equal(controller.getState().startedSync, true);
  });

  it('recovers when start throws a generic error', () => {
    const { controller, notes, keyboard } = makeController();
    FakeRecognition.throwOnStart = new Error('not allowed from this context');
    const result = controller.handleTap();
    assert.equal(result.action, 'error');
    assert.equal(controller.getState().phase, 'idle');
    assert.match(notes.join(' '), /Voice didn’t start/);
    assert.equal(keyboard[0].reason, 'start-failed');
  });

  it('uses the watchdog when recognition never starts', () => {
    const { controller, notes, timers, keyboard } = makeController();
    controller.handleTap();
    assert.equal(controller.getState().phase, 'starting');
    timers.tick(50);
    assert.equal(controller.getState().phase, 'idle');
    assert.match(notes.join(' '), /Voice didn’t start/);
    assert.equal(keyboard[0].reason, 'watchdog');
  });

  it('never looks dead when SpeechRecognition is missing and recording is unavailable', () => {
    const { controller, notes, keyboard } = makeController({
      SpeechRecognition: null,
      env: { hasSpeechRecognition: false, isIOS: true, isIOSSafari: true }
    });
    const result = controller.handleTap();
    assert.equal(result.action, 'fallback');
    assert.match(notes.join(' '), /microphone|type|keyboard/i);
    assert.equal(keyboard[0].reason, 'unsupported');
    assert.equal(controller.getState().listening, false);
  });

  it('shows spoken words as interim results while listening', () => {
    const { controller, transcripts } = makeController();
    controller.handleTap();
    const rec = FakeRecognition.instances[0];
    rec.onstart();
    rec.onresult(resultEvent('Tomorrow at', false));
    assert.equal(transcripts.at(-1).text, 'Tomorrow at');
    assert.equal(transcripts.at(-1).interim, true);
    rec.onresult(resultEvent('Tomorrow at 10am hair appointment', true));
    rec.onend();
    assert.equal(controller.getState().phase, 'idle');
  });
});

function fakeStream() {
  const track = { stopped: false, stop() { this.stopped = true; } };
  return {
    track,
    getTracks() { return [track]; }
  };
}

function FakeMediaRecorder(stream, options) {
  FakeMediaRecorder.instances.push(this);
  this.stream = stream;
  this.mimeType = (options && options.mimeType) || 'audio/webm';
  this.state = 'inactive';
}
FakeMediaRecorder.instances = [];
FakeMediaRecorder.reset = function () { FakeMediaRecorder.instances = []; };
FakeMediaRecorder.isTypeSupported = function (type) { return /webm|mp4/.test(type); };
FakeMediaRecorder.prototype.start = function () {
  this.state = 'recording';
  if (this.ondataavailable) this.ondataavailable({ data: new Blob(['voice-bytes'], { type: this.mimeType }) });
};
FakeMediaRecorder.prototype.stop = function () {
  this.state = 'inactive';
  if (this.onstop) this.onstop();
};

function makeRecorderController(overrides) {
  FakeRecognition.reset();
  FakeMediaRecorder.reset();
  const notes = [];
  const transcripts = [];
  const finals = [];
  const states = [];
  const keyboard = [];
  const timers = fakeTimers();
  const stream = fakeStream();
  let gumCalls = 0;
  const controller = Voice.createController(Object.assign({
    SpeechRecognition: FakeRecognition,
    getUserMedia: () => {
      gumCalls += 1;
      return Promise.resolve(stream);
    },
    MediaRecorder: FakeMediaRecorder,
    transcribeBlob: async () => 'Tomorrow at 10am hair appointment',
    env: {
      hasSpeechRecognition: true,
      hasGetUserMedia: true,
      canRecord: true,
      isIOS: true,
      isIOSSafari: false,
      isIOSNonSafariBrowser: true
    },
    getLang: () => 'en-ZA',
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    startWatchdogMs: 50,
    stopWatchdogMs: 40,
    maxRecordMs: 5000,
    onNote: (msg) => notes.push(msg),
    onTranscript: (info) => transcripts.push(info),
    onFinal: (text) => finals.push(text),
    onState: (state) => states.push(state),
    onNeedKeyboard: (info) => keyboard.push(info)
  }, overrides || {}));
  return { controller, notes, transcripts, finals, states, keyboard, timers, stream, gumCalls: () => gumCalls };
}

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
}

describe('microphone recorder fallback', () => {
  it('starts the microphone on iPhone Chrome instead of sending the user to the keyboard', async () => {
    const ctx = makeRecorderController();
    const result = ctx.controller.handleTap();
    assert.equal(result.action, 'record');
    assert.equal(result.startedSync, true);
    assert.equal(ctx.gumCalls(), 1);
    assert.equal(FakeRecognition.instances.length, 0);
    await flush();
    assert.equal(ctx.controller.getState().listening, true);
    assert.equal(ctx.controller.getState().engine, 'record');
    assert.match(ctx.transcripts.map((t) => t.text).join(' '), /Listening/);
    ctx.controller.handleTap();
    await flush();
    await flush();
    assert.deepEqual(ctx.finals, ['Tomorrow at 10am hair appointment']);
    assert.equal(ctx.controller.getState().phase, 'idle');
    assert.equal(ctx.stream.track.stopped, true);
    assert.equal(ctx.keyboard.length, 0);
  });

  it('records and transcribes when SpeechRecognition is missing', async () => {
    const ctx = makeRecorderController({
      SpeechRecognition: null,
      env: { hasSpeechRecognition: false, hasGetUserMedia: true, canRecord: true, isIOS: true, isIOSSafari: true }
    });
    const result = ctx.controller.handleTap();
    assert.equal(result.action, 'record');
    await flush();
    ctx.controller.stop();
    await flush();
    await flush();
    assert.deepEqual(ctx.finals, ['Tomorrow at 10am hair appointment']);
    assert.equal(ctx.keyboard.length, 0);
  });

  it('falls back to recording when SpeechRecognition cannot capture audio', async () => {
    const ctx = makeRecorderController({
      env: { hasSpeechRecognition: true, hasGetUserMedia: true, canRecord: true, isAndroid: true }
    });
    const first = ctx.controller.handleTap();
    assert.equal(first.action, 'start');
    FakeRecognition.instances[0].onerror({ error: 'audio-capture' });
    await flush();
    assert.equal(ctx.controller.getState().engine, 'record');
    assert.equal(ctx.gumCalls(), 1);
    ctx.controller.stop();
    await flush();
    await flush();
    assert.deepEqual(ctx.finals, ['Tomorrow at 10am hair appointment']);
  });

  it('tells the user when a recording produced no words', async () => {
    const ctx = makeRecorderController({
      transcribeBlob: async () => ''
    });
    ctx.controller.handleTap();
    await flush();
    ctx.controller.stop();
    await flush();
    await flush();
    assert.equal(ctx.finals.length, 0);
    assert.match(ctx.notes.join(' '), /didn’t catch that/);
    assert.equal(ctx.controller.getState().phase, 'idle');
  });

  it('asks for microphone permission instead of jumping to the keyboard when access is blocked', async () => {
    const ctx = makeRecorderController({
      getUserMedia: () => Promise.reject(Object.assign(new Error('denied'), { name: 'NotAllowedError' })),
      SpeechRecognition: null,
      env: { hasSpeechRecognition: false, hasGetUserMedia: true, canRecord: true }
    });
    ctx.controller.handleTap();
    await flush();
    await flush();
    assert.equal(ctx.controller.getState().phase, 'idle');
    assert.match(ctx.notes.join(' '), /Microphone access was blocked/);
    assert.equal(ctx.keyboard[0].reason, 'not-allowed');
  });
});
