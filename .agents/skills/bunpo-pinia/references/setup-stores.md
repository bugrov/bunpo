# Setup Stores

- Определяй стор через `defineStore` со стабильным уникальным идентификатором. Создавай `ref` внутри setup-функции. Возвращай всё реактивное состояние стора, которое Pinia должна учитывать при гидратации, в DevTools и плагинах.
- Вычисляй производные значения через `computed` без побочных эффектов. Помещай переходы состояния и асинхронные операции в actions. Политику повторов, ошибок и сброса выбирай по поведению конкретной задачи.
- Читай state и getters через объект стора или `storeToRefs(store)`. Actions можно деструктурировать напрямую. Составляй сторы без циклической зависимости при инициализации.
- Используй вывод типов для простых значений, явно типизируй пустые коллекции и состояние с `null`. Общие модели и DTO импортируй из существующих файлов типов. Новые именованные типы объявляй в отдельных файлах по правилам Bunpo.
- Если экрану нужен сброс, реализуй его как action с возвратом к исходному состоянию. Setup Store не получает встроенный `$reset` из Option Store.

Минимальный пример для будущей задачи с общим выбором тем:

```ts
export const useTopicSelectionStore = defineStore('topic-selection', () => {
  const selectedIds = ref<string[]>([]);
  const count = computed(() => selectedIds.value.length);

  const select = (id: string) => {
    if (!selectedIds.value.includes(id)) {
      selectedIds.value.push(id);
    }
  };

  const reset = () => {
    selectedIds.value = [];
  };

  return { selectedIds, count, select, reset };
});
```

В компоненте используй `const { selectedIds, count } = storeToRefs(store)`. Повторный выбор того же ID не должен менять счётчик.
