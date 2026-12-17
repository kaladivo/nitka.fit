import { useLayoutEffect, useState } from 'react'

type Browser = EventTarget & { history: Pick<History, 'go' | 'pushState' | 'replaceState'> }

// Only an opaque key goes into browser history. The routes live for one signed-in
// (or signed-out) view, so traversing old entries can't reopen another account.
export function navigation<T>(root: T, render: (route: T) => void, browser?: Browser) {
  const entry = (route: T) => ({ key: crypto.randomUUID(), route })
  const stack = [entry(root)]
  let index = 0
  let locked = false

  function replace(route: T) {
    stack[index] = entry(route)
    browser?.history.replaceState(stack[index].key, '')
    render(route)
  }

  function push(route: T) {
    const next = entry(route)
    browser?.history.pushState(next.key, '')
    stack.splice(++index, Infinity, next)
    render(route)
  }

  function pop(event: Event) {
    const target = stack.findIndex(e => e.key === (event as PopStateEvent).state)
    if (locked) {
      if (target >= 0 && target !== index) browser?.history.go(index - target)
      return
    }
    if (target < 0) {
      stack.splice(1)
      index = 0
      replace(stack[0].route)
      return
    }
    index = target
    render(stack[index].route)
  }

  function backTo(matches: (route: T) => boolean, finished = false) {
    let target = index - 1
    while (target > 0 && !matches(stack[target].route)) target--
    if (target < 0) return replace(stack[0].route)
    // A completed flow may still be reachable via Forward. Retire its forms and confirmations.
    if (finished) for (const entry of stack.slice(target + 1)) entry.route = stack[target].route
    if (browser) browser.history.go(target - index)
    else {
      index = target
      render(stack[index].route)
    }
  }

  return {
    push, replace, back: () => backTo(() => true),
    finish: (matches: (route: T) => boolean) => backTo(matches, true),
    lock(value: boolean) { locked = value },
    listen() {
      browser?.history.replaceState(stack[index].key, '')
      browser?.addEventListener('popstate', pop)
      return () => browser?.removeEventListener('popstate', pop)
    },
  }
}

export function useNavigation<T>(root: T) {
  const [route, render] = useState(root)
  const [nav] = useState(() => navigation(root, render, typeof window !== 'undefined' && window.history ? window : undefined))
  useLayoutEffect(nav.listen, [nav])
  return [route, nav] as const
}
