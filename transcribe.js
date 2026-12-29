// Mishy Days - on-device transcription for browsers that can record but cannot
// run the Web Speech recognizer (iPhone Chrome, Home Screen fallback, Firefox).
(function (root) {
  'use strict';

  const TRANSFORMERS_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/+esm';
  const TARGET_RATE = 16000;

  let loader = null;
  let pipelines = {};

  // Quantized Whisper tiny downloads, measured from the Hugging Face ONNX files
  // Transformers.js fetches for dtype q8, plus tokenizer and config.
  const MODEL_DOWNLOAD = {
    english: {
      model: 'Xenova/whisper-tiny.en',
      bytes: 42985755,
      label: 'about 43 MB'
    },
    afrikaans: {
      model: 'Xenova/whisper-tiny',
      bytes: 43622127,
      label: 'about 44 MB'
    }
  };

  function langToWhisper(lang) {
    if (lang === 'af-ZA') return { model: 'Xenova/whisper-tiny', language: 'afrikaans' };
    return { model: 'Xenova/whisper-tiny.en', language: 'english' };
  }

  function modelDownload(lang) {
    return lang === 'af-ZA' ? MODEL_DOWNLOAD.afrikaans : MODEL_DOWNLOAD.english;
  }

  function loadTransformers() {
    if (!loader) {
      loader = import(TRANSFORMERS_URL).then((mod) => {
        const env = mod.env || {};
        env.allowLocalModels = false;
        env.useBrowserCache = true;
        if (env.backends && env.backends.onnx && env.backends.onnx.wasm) {
          env.backends.onnx.wasm.numThreads = 1;
        }
        return mod;
      }).catch((err) => {
        loader = null;
        throw err;
      });
    }
    return loader;
  }

  async function getPipeline(lang, onProgress) {
    const spec = langToWhisper(lang);
    if (pipelines[spec.model]) return { transcriber: pipelines[spec.model], spec: spec };
    const mod = await loadTransformers();
    const transcriber = await mod.pipeline('automatic-speech-recognition', spec.model, {
      device: 'wasm',
      dtype: 'q8',
      progress_callback: typeof onProgress === 'function' ? onProgress : undefined
    });
    pipelines[spec.model] = transcriber;
    return { transcriber: transcriber, spec: spec };
  }

  function mixToMono(buffer) {
    if (buffer.numberOfChannels === 1) return buffer.getChannelData(0);
    const length = buffer.length;
    const mixed = new Float32Array(length);
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const data = buffer.getChannelData(c);
      for (let i = 0; i < length; i++) mixed[i] += data[i] / buffer.numberOfChannels;
    }
    return mixed;
  }

  function resample(input, fromRate, toRate) {
    if (!fromRate || fromRate === toRate) return input;
    const ratio = fromRate / toRate;
    const outLength = Math.max(1, Math.round(input.length / ratio));
    const out = new Float32Array(outLength);
    for (let i = 0; i < outLength; i++) {
      const src = i * ratio;
      const left = Math.floor(src);
      const right = Math.min(left + 1, input.length - 1);
      const frac = src - left;
      out[i] = input[left] * (1 - frac) + input[right] * frac;
    }
    return out;
  }

  async function blobToAudio(blob) {
    const AudioCtx = root.AudioContext || root.webkitAudioContext;
    if (!AudioCtx) throw new Error('AudioContext missing');
    const ctx = new AudioCtx();
    try {
      if (ctx.state === 'suspended' && ctx.resume) await ctx.resume();
      const buffer = await ctx.decodeAudioData(await blob.arrayBuffer());
      const mono = mixToMono(buffer);
      return resample(mono, buffer.sampleRate, TARGET_RATE);
    } finally {
      try { await ctx.close(); } catch (e) {}
    }
  }

  async function transcribeBlob(blob, lang, onProgress) {
    if (!blob || !blob.size) return '';
    if (typeof onProgress === 'function') onProgress({ status: 'decode' });
    const audio = await blobToAudio(blob);
    if (typeof onProgress === 'function') onProgress({ status: 'model' });
    const ready = await getPipeline(lang || 'en-ZA', onProgress);
    const options = {
      chunk_length_s: 30,
      stride_length_s: 5
    };
    if (ready.spec.language && ready.spec.model.indexOf('.en') < 0) {
      options.language = ready.spec.language;
      options.task = 'transcribe';
    }
    const result = await ready.transcriber(audio, options);
    const text = result && (result.text || (result[0] && result[0].text)) || '';
    return String(text)
      .replace(/\[(BLANK_AUDIO|MUSIC|NOISE|SILENCE|INAUDIBLE)\]/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  const api = {
    TRANSFORMERS_URL: TRANSFORMERS_URL,
    langToWhisper: langToWhisper,
    modelDownload: modelDownload,
    MODEL_DOWNLOAD: MODEL_DOWNLOAD,
    transcribeBlob: transcribeBlob
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MishyTranscribe = api;
})(typeof window !== 'undefined' ? window : globalThis);
