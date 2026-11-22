// Показывать ли фуригану. Хранится в cookie (не секрет): переживает перезагрузку и не требует прямого доступа к localStorage.
// Позже источником правды станет настройка пользователя в БД (синхронизация телефон и ПК), cookie останется быстрым кэшем.
export const useFurigana = () => {
  return useCookie<boolean>('furigana', { default: () => true, maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' });
};
