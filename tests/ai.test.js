import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTiming } from '../src/lib/ai.js';

test('parseTiming adds read + understand and clamps', () => {
  const m = parseTiming([
    { page: 4, read_sec: 112, understand_sec: 90, difficulty: 3, topic: 'Problem statement', why: '205 words + trend chart' },
    { page: 1, read_sec: 15, understand_sec: 5, difficulty: 1 },
    { page: 9, read_sec: 2000, understand_sec: 0, difficulty: 9 },
    { page: 0, read_sec: 10 },
  ]);
  assert.equal(m.get(4).seconds, 202);
  assert.equal(m.get(1).seconds, 20);
  assert.equal(m.get(9).seconds, 900);
  assert.equal(m.get(9).difficulty, 5);
  assert.equal(m.has(0), false);
});

test('quiz questions are asked in English and kept short, even when explanations are Hinglish', async () => {
  const { generateSlideQuestion } = await import('../src/lib/ai.js');
  let sent = null;
  globalThis.fetch = async (url, init) => {
    sent = JSON.parse(init.body);
    const reply = { q: 'What does bubble sort compare?', options: ['Adjacent pairs', 'Random pairs', 'First and last', 'Only pivots'], answer: 0, solution: 'It swaps neighbouring items that are out of order.' };
    return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] }) };
  };
  const q = await generateSlideQuestion({ apiKey: 'k', model: 'm', language: 'Hinglish', quizLanguage: 'English' }, { page: 4, text: 'Bubble sort compares adjacent pairs.' });
  const system = sent.systemInstruction.parts[0].text;
  const prompt = sent.contents[0].parts[0].text;
  assert.ok(system.includes('simple English'), system);
  assert.ok(!system.includes('Hinglish'), system);
  assert.ok(prompt.includes('at most 15 words') && prompt.includes('MOST IMPORTANT'), prompt);
  assert.equal(q.options.length, 4);
  assert.equal(q.answer, 0);
});
