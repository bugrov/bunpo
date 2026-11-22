---
name: bunpo-api-design
description: Проектируй и проверяй контракты REST API Bunpo при добавлении или изменении эндпоинтов Nitro, форматов DTO, ошибок, фильтрации и пагинации.
---

# REST API Bunpo

Применяй `AGENTS.md` и [nuxt-review](../nuxt-review/SKILL.md). Для реализации защитных мер используй [bunpo-api-security](../bunpo-api-security/SKILL.md).

1. Найди существующий обработчик, потребителей, DTO и тесты. Зафиксируй для задачи маршрут, метод, вход, ответ, ошибки и границы совместимости.
2. Для нового ресурса выбери файловый маршрут Nitro в `server/api/` и подходящий HTTP-метод. Сохраняй существующие URL и форму ответов, если задача не меняет контракт. При редактировании записи опиши последствия повторного запроса.
3. Валидируй параметры через `getValidatedRouterParams` или `getValidatedQuery` с `zodValidator(schema)`. Для существующих JSON-мутаций используй `readValidatedJsonBody`. Размещай общие схемы в `shared/schemas/`, DTO и именованные типы в соответствующих отдельных файлах. Используй вывод типов из Zod и Drizzle и выбирай только нужные поля.
4. Проверь контракт по [справочнику](references/contracts.md), включая успешный ответ и ошибки. Если запрос относится к коллекции, добавляй фильтры, сортировку и пагинацию по потребности клиента.

Источники адаптации — [rest-api-design](https://github.com/secondsky/claude-skills/tree/88378361314f558fb719aec0af9fd898ab36f0b2/plugins/rest-api-design) и [api-design-principles](https://github.com/secondsky/claude-skills/tree/88378361314f558fb719aec0af9fd898ab36f0b2/plugins/api-design-principles) Second Sky 3.9.0.
