import { toKana } from 'wanakana';

// Ромадзи в кану на лету: хвостовое «n» остаётся, пока не набрана следующая буква (иначе «na» не получится).
export const toKanaLive = (value: string): string => toKana(value, { IMEMode: true });

// Окончательное преобразование при отправке ответа: хвостовое «n» становится «ん».
export const toKanaFinal = (value: string): string => toKana(value);
