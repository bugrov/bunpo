<script setup lang="ts">
const furigana = useFurigana();
</script>

<template>
  <UiButton
    :aria-pressed="furigana"
    size="sm"
    variant="outline"
    @click="furigana = !furigana"
  >
    Фуригана: {{ furigana ? 'вкл' : 'выкл' }}
  </UiButton>
</template>
