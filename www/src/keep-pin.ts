/** pltly unpins a plot's soloed trace (one station, day type, crossing, …) on any click outside elements marked
 *  `data-pltly-keep-pin`, like the plots' control rows. The pickers' lists render in portals under `<body>`, outside
 *  those rows, so each picker marks its list with these `panelProps`; else a click in a list would first unpin, then
 *  apply the click to the unpinned selection. */
export const keepPinPanel = { 'data-pltly-keep-pin': '' } as const
