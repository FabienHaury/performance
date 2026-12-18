import useDimensions from '../../hooks/useDimensions'
import NetworkCanvas from '../NetworkCanvas/NetworkCanvas'
import './ChartWrapper.css'

export default function ChartWrapper({ data, loading }) {
  const { width, height, containerRef } = useDimensions()
  return (
    <div className="chart-wrapper" ref={containerRef}>
      {width > 0 && height > 0 && data && !loading
        ? <NetworkCanvas data={data} width={width} height={height} />
        : <div className="chart-placeholder" aria-hidden="true">Preparing network…</div>}
    </div>
  )
}
