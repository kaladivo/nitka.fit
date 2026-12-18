if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})

const menu = document.getElementById('main-menu')!
matchMedia('(max-width: 820px)').addEventListener('change', () => menu.hidePopover?.())
menu.addEventListener('click', event => {
  if (event.target === menu || event.target instanceof HTMLAnchorElement) menu.hidePopover()
})
menu.addEventListener('focusout', event => {
  if (event.relatedTarget instanceof Element && !event.relatedTarget.closest('header')) menu.hidePopover()
})
