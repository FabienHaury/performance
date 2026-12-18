import { useCallback, useEffect, useState } from 'react'

export default function useDimensions() {
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 })
  const [element, setElement] = useState(null)
  const containerRef = useCallback((node) => setElement(node), [])

  useEffect(() => {
    if (!element) return undefined
    const measure = () => {
      const rect = element.getBoundingClientRect()
      const next = { width: Math.floor(rect.width), height: Math.floor(rect.height) }
      setDimensions((current) => current.width === next.width && current.height === next.height ? current : next)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [element])

  return { ...dimensions, containerRef }
}
