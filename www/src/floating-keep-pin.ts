/** pltly unpins a plot's soloed trace (one station, day type, crossing, …) on any click outside elements marked
 *  `data-pltly-keep-pin`, like the plots' control rows. Floating UI renders the pickers' lists (and tooltips) in
 *  portals under `<body>`, outside those rows, so a click in a list would first unpin, then apply the click to the
 *  unpinned selection. Marks each portal as it's added. */
export function keepPinInFloatingPortals(): void {
  new MutationObserver(records => {
    for (const { addedNodes } of records) {
      for (const node of addedNodes) {
        if (node instanceof HTMLElement && node.hasAttribute('data-floating-ui-portal')) {
          node.setAttribute('data-pltly-keep-pin', '')
        }
      }
    }
  }).observe(document.body, { childList: true })
}
