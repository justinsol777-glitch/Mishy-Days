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
});
