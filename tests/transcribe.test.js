'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Transcribe = require('../transcribe.js');

describe('on-device transcription helpers', () => {
  it('uses an English Whisper model for English and a multilingual model for Afrikaans', () => {
    assert.deepEqual(Transcribe.langToWhisper('en-ZA'), { model: 'Xenova/whisper-tiny.en', language: 'english' });
    assert.deepEqual(Transcribe.langToWhisper('en-GB'), { model: 'Xenova/whisper-tiny.en', language: 'english' });
    assert.deepEqual(Transcribe.langToWhisper('af-ZA'), { model: 'Xenova/whisper-tiny', language: 'afrikaans' });
  });

  it('loads Transformers from a pinned CDN module URL', () => {
    assert.match(Transcribe.TRANSFORMERS_URL, /@huggingface\/transformers@3\.8\.1/);
  });

  it('reports the quantized model download size for English and Afrikaans', () => {
    const english = Transcribe.modelDownload('en-ZA');
    const afrikaans = Transcribe.modelDownload('af-ZA');
    assert.equal(english.model, 'Xenova/whisper-tiny.en');
    assert.equal(afrikaans.model, 'Xenova/whisper-tiny');
    assert.equal(english.bytes, 42985755);
    assert.equal(afrikaans.bytes, 43622127);
    assert.match(english.label, /43 MB/);
    assert.match(afrikaans.label, /44 MB/);
  });
});
