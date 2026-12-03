# Debounce

Wait until the user stops typing, then act once. Naveta saves your notes this way.

```js
function debounce(fn, ms) {
  let timer
  return (...args) => {
    clearTimeout(timer)
    timer = setTimeout(() => fn(...args), ms)
  }
}
```

Used in: every editor that does not want to save on each keystroke.
