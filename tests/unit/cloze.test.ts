import { describe, expect, it } from 'vitest';
import { parseCloze } from '../../shared/utils/cloze';

describe('parseCloze', () => {
  it('разбирает текст с пропусками и сохраняет разметку фуриганы в обычных частях', () => {
    expect(parseCloze('{私|わたし}は{{がくせい|学生}}です。')).toEqual([
      { kind: 'text', text: '{私|わたし}は' },
      { kind: 'blank', answers: ['がくせい', '学生'] },
      { kind: 'text', text: 'です。' },
    ]);
  });

  it('поддерживает несколько пропусков подряд и пропуск без вариантов', () => {
    expect(parseCloze('{{がくせい|学生}}{{です}}。')).toEqual([
      { kind: 'blank', answers: ['がくせい', '学生'] },
      { kind: 'blank', answers: ['です'] },
      { kind: 'text', text: '。' },
    ]);
  });

  it('текст без пропусков остаётся одним текстовым сегментом', () => {
    expect(parseCloze('これは本です。')).toEqual([{ kind: 'text', text: 'これは本です。' }]);
  });
});
