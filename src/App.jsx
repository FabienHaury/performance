import { useEffect, useState } from 'react'
import ChartWrapper from './components/ChartWrapper/ChartWrapper'
import { loadOpenFlights } from './utils/openFlightsParser'
import './App.css'

function App() {
  const [data, setData] = useState(null)
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    loadOpenFlights(controller.signal)
      .then((result) => {
        setData(result)
        setStatus('ready')
      })
      .catch((cause) => {
        if (cause.name !== 'AbortError') {
          setError(cause.message || 'Something went wrong while loading the data.')
          setStatus('error')
        }
      })
    return () => controller.abort()
  }, [attempt])

  const retry = () => {
    setStatus('loading')
    setError('')
    setAttempt((value) => value + 1)
  }

  return (
    <main className="app-shell">
      <section className="intro" id="top">
        <div>
          <h1>Where the world<br /><em>takes flight.</em></h1>
          <p className="intro-copy">Explore the global web of airports and airline connections. Move across the network to discover individual airports.</p>
        </div>
        <div className="legend" aria-label="Map legend">
          <span><i className="legend-dot hub" /> Major hubs</span>
          <span><i className="legend-dot airport" /> Airports</span>
          <span><i className="legend-line" /> Flight routes</span>
          <span><i className="legend-line selected-path" /> Selected path</span>
          <span><i className="legend-dot route-start" /> Path start</span>
          <span><i className="legend-dot route-end" /> Path finish</span>
        </div>
      </section>
      <section className="visual-section" aria-label="Interactive airline network">
        <div className="visual-heading">
          <div><span className="live-indicator" /> <span>{status === 'ready' ? 'NETWORK LIVE' : status === 'error' ? 'DATA UNAVAILABLE' : 'LOADING NETWORK'}</span></div>
          <span className="visual-hint">HOVER OVER A NODE TO EXPLORE</span>
        </div>
        <div className="visual-frame">
          <ChartWrapper data={data} loading={status !== 'ready'} />
          {status === 'loading' && <div className="overlay-message">Loading airports and routes…</div>}
          {status === 'error' && <div className="overlay-message error-message"><strong>Could not load the network</strong><span>{error}</span><button onClick={retry}>Try again</button></div>}
        </div>
        <div className="data-footer">
          <span>DATA SOURCE <a href="https://openflights.org/data" target="_blank" rel="noreferrer">OPENFLIGHTS</a></span>
          <span>{data ? `${data.nodes.length.toLocaleString()} AIRPORTS  ·  ${data.links.length.toLocaleString()} ROUTES` : 'AIRPORTS  ·  ROUTES'}</span>
        </div>
      </section>
      <footer className="page-footer">
        <span className="footer-note-left">AN EXPERIMENT IN GLOBAL CONNECTIVITY</span>
        <span className="footer-credit">
          Fabien Haury 2026 for{' '}
          <a
            href="https://www.react-graph-gallery.com/react-d3-dataviz-course"
            target="_blank"
            rel="noopener noreferrer"
          >
            react-d3-dataviz-course
          </a>
        </span>
        <span className="footer-note-right">BUILT WITH REACT + D3-FORCE</span>
      </footer>
    </main>
  )
}

export default App
