document.documentElement.dataset.theme = localStorage.getItem('goals.theme') ??
  (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
