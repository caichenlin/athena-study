import test from 'node:test';
import assert from 'node:assert/strict';
import { matchFill, gradeObjective, summarize } from '../src/lib/features/grade.js';
test('matchFill: whitespace/width/case, accept list, numeric tolerance', () => {
  assert.ok(matchFill(' t ', 't'));
  assert.ok(matchFill('Ｔ', 't'));
  assert.ok(matchFill('t分配', 't', ['t分配', 'Student t']));
  assert.ok(matchFill('student T', 't', ['Student t']));
  assert.ok(matchFill('0.0668', '0.067'));            // 0.3% 誤差
  assert.ok(!matchFill('0.07', '0.0668'));             // 4.8% 誤差
  assert.ok(matchFill('1,000', '1000'));
  assert.ok(matchFill('2i', '2i'));
  assert.ok(!matchFill('2i+1', '2i'));
  assert.ok(!matchFill('', '2i'));
  assert.ok(matchFill('6.68%', '0.0668'));
});
test('gradeObjective', () => {
  assert.equal(gradeObjective({ type: 'choice', answer: 'B', points: 5 }, 'B').earned, 5);
  assert.equal(gradeObjective({ type: 'choice', answer: 'B', points: 5 }, 'A').earned, 0);
  assert.equal(gradeObjective({ type: 'tf', answer: false, points: 5 }, false).correct, true);
  assert.equal(gradeObjective({ type: 'tf', answer: false, points: 5 }, undefined).correct, false);
});
test('summarize by chapter and type', () => {
  const exam = { questions: [{ id: 'a', type: 'choice', points: 40, chapterId: 'c1', chapterTitle: 'A' }, { id: 'b', type: 'calc', points: 60, chapterId: 'c2', chapterTitle: 'B' }] };
  const s = summarize(exam, { a: { earned: 40, correct: true }, b: { earned: 30, correct: false } });
  assert.equal(s.score, 70);
  assert.deepEqual([s.byChapter.c1.correct, s.byChapter.c2.earned, s.byType.calc.max], [1, 30, 60]);
});
