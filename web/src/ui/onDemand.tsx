import { lazy, useState, type ComponentType } from 'react'

export type OnDemand<P> = ComponentType<P> & { preload: () => Promise<unknown> }

/**
 * `React.lazy` that can be fetched ahead. Once its chunk is here the component
 * renders in the same pass; `lazy` alone always shows its fallback first, which
 * between two screens is a blank flash. A mounted instance never changes type.
 */
export function onDemand<P extends object>(load: () => Promise<ComponentType<P>>): OnDemand<P> {
  let ready: ComponentType<P> | null = null
  const fetchIt = () => load().then((component) => { ready = component; return component })
  const Later = lazy(() => fetchIt().then((component) => ({ default: component }))) as unknown as ComponentType<P>
  function Loaded(props: P) {
    const [Component] = useState<ComponentType<P>>(() => ready ?? Later)
    return <Component {...props} />
  }
  return Object.assign(Loaded, { preload: () => (ready === null ? fetchIt() : Promise.resolve()) })
}
