declare const __ASSETS__: string

/** Address of a file in `public/`. The version lets it be cached for good and still be replaced. */
export const asset = (path: string) => `${path}?v=${__ASSETS__}`
