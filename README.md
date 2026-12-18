# Airline Atlas

An interactive visualization of the global airport network. Airline Atlas turns the OpenFlights airport and route datasets into a force-directed network rendered on an HTML Canvas. Explore airport connectivity, identify major hubs, select routes through the network, and inspect the great-circle distance covered by a selected path.

> **Project context:** This project was created as an experiment in global connectivity for the [React + D3 Data Visualization Course](https://www.react-graph-gallery.com/react-d3-dataviz-course).

## Contents

- [Features](#features)
- [Data source and data model](#data-source-and-data-model)
- [Distance calculation](#distance-calculation)
- [Network layout](#network-layout)
- [Route analysis](#route-analysis)
- [Interaction guide](#interaction-guide)
- [Rendering and performance](#rendering-and-performance)
- [Technology stack](#technology-stack)
- [Run locally](#run-locally)
- [Project structure](#project-structure)
- [Limitations and interpretation](#limitations-and-interpretation)
- [Deployment](#deployment)

## Features

- Loads airport and airline-route data from OpenFlights.
- Displays airports as nodes and routes as connecting edges.
- Uses a Canvas renderer to draw the network.
- Uses a D3 force simulation to organize the network, with more connected airports drawn toward the center and less connected airports toward outer bands.
- Automatically identifies major hubs from network connectivity.
- Offers **Primary**, **Shortest**, and **Longest** route-analysis modes.
- Highlights a selected path and visually distinguishes its start and finish airports.
- Calculates the great-circle distance of each route leg and displays the sum for the selected path.
- Supports airport hover, click-to-pin selection, panning, zooming, and resetting the view.
- Adapts to its container size and high-DPI displays.

## Data source and data model

The application downloads two files from the OpenFlights data repository:

- [`airports.dat`](https://github.com/jpatokal/openflights/blob/master/data/airports.dat) — airport identifiers, names, locations, coordinates, and related metadata.
- [`routes.dat`](https://github.com/jpatokal/openflights/blob/master/data/routes.dat) — airline route records, including source and destination airport identifiers.

The files are fetched directly from the repository at runtime. Both requests are started together, and the loading operation supports cancellation if the component unmounts or a retry is triggered.

### Parsing and joining

The files use OpenFlights' comma-separated format, including quoted fields. They are parsed with `csvParseRows` from `d3-dsv` rather than by splitting lines or fields manually.

Airport records are normalized into objects with fields such as:

| Field | Description |
|---|---|
| `id` | OpenFlights numeric airport ID |
| `name` | Airport name |
| `city` | City |
| `country` | Country |
| `iata` / `icao` | Airport codes, when available |
| `latitude` / `longitude` | Geographic coordinates in decimal degrees |
| `altitude` | Airport altitude from the source data |
| `degree` | Number of route incidences used by the network visualization |

Route records are joined to airports using the OpenFlights numeric airport IDs. Routes with missing or invalid endpoint IDs, or endpoints that do not exist in the parsed airport list, are discarded. Each retained route contains its source and target airport IDs, airline and aircraft metadata where available, and a calculated `distanceKm` value.

### Isolated airports

Airports with no route connections are removed before the network is rendered. The filter is based on route incidence: an airport is retained if at least one route references it as a source or target.

This is **not** a filter for reachability from a major hub. A small or disconnected group of airports remains in the dataset if its airports have route connections to one another.

## Distance calculation

The source data provides airport coordinates, not a precomputed distance for every route. Airline Atlas calculates the great-circle distance between the two airports at each end of a route using the **Haversine formula**.

The calculation is implemented in [`src/utils/distance.js`](src/utils/distance.js).

### Haversine formula

For two points on a sphere, define:

- \(\phi_1\), \(\phi_2\): latitudes of the first and second airports, in radians.
- \(\lambda_1\), \(\lambda_2\): longitudes of the first and second airports, in radians.
- \(\Delta\phi = \phi_2 - \phi_1\).
- \(\Delta\lambda = \lambda_2 - \lambda_1\).
- \(R\): mean Earth radius, set here to **6,371.0088 km**.

First calculate the Haversine term:

\[
a = \sin^2\left(\frac{\Delta\phi}{2}\right)
  + \cos(\phi_1)\cos(\phi_2)
    \sin^2\left(\frac{\Delta\lambda}{2}\right)
\]

Then calculate the central angle \(c\):

\[
c = 2\operatorname{atan2}\left(\sqrt{a},\sqrt{1-a}\right)
\]

Finally, the great-circle distance is:

\[
\boxed{d = R \cdot c}
\]

The result is a distance in kilometres because the Earth radius is expressed in kilometres. The implementation converts the input coordinates from degrees to radians before applying the formula.

### Adding the distance along a selected path

A selected path is an ordered list of airport IDs:

\[
P = [v_0, v_1, \ldots, v_n]
\]

The total path distance is the sum of the great-circle distances of each consecutive leg:

\[
\boxed{D(P) = \sum_{i=0}^{n-1} d(v_i, v_{i+1})}
\]

In other words, the application calculates the distance from the first airport to the second, adds the distance from the second to the third, and continues until the final airport. The tooltip displays this accumulated total in kilometres.

**Important:** this is the sum of the legs in the selected network path. It is not the direct great-circle distance between the path's first and last airports, and it is not a measurement of the actual flown track. Real-world flight paths can differ because of air traffic control, weather, aircraft routing, and other operational constraints.

### Where the calculation happens

- Each route's `distanceKm` is calculated once while route data is parsed.
- When a route path is displayed, the tooltip adds the distances for the consecutive airport pairs in that path.
- Distance calculations are not performed on every Canvas animation tick or every pointer-move event.

This keeps the distance feature separate from the repeated drawing work.

## Network layout

The network is positioned with `d3-force` in [`src/components/NetworkCanvas/NetworkCanvas.jsx`](src/components/NetworkCanvas/NetworkCanvas.jsx).

The simulation combines several forces:

- **Link force (`forceLink`):** connects airports that share a route and encourages a consistent link distance.
- **Many-body force (`forceManyBody`):** applies repulsion between nodes to help spread the network out.
- **Collision force (`forceCollide`):** reduces node overlap.
- **Center force (`forceCenter`):** keeps the overall network centered in the available drawing area.
- **Radial force (`forceRadial`):** creates degree-based bands around the center. Airports with higher route degree are attracted closer to the center; airports with fewer connections are attracted farther out.

The radial target uses logarithmic degree scaling. This softens the difference between very large hubs and the rest of the network, helping avoid a layout in which a few highly connected airports push almost every other airport to the perimeter.

The initial node positions are seeded from airport longitude and latitude. The force simulation then adjusts those positions to produce the network layout. Consequently, the final visualization is a connectivity layout, **not a geographic map projection**: the position of a node after the simulation should not be read as its literal geographic location.

## Route analysis

Route analysis is prepared from the loaded network in [`src/utils/routeAnalysis.js`](src/utils/routeAnalysis.js). An adjacency structure and airport lookup map are built so route queries can use airport IDs efficiently.

For this visualization, route connections are treated as traversable in either direction. This is a network-connectivity abstraction; it does not represent a check of whether a particular airline operates a scheduled service in both directions.

### Major hubs

Airports are ranked by the number of distinct neighboring airports in the network. The top 1% are used as the initial hub cutoff, with ties at the cutoff included. Airports with no connections are not considered hubs.

The same automatically detected hub set is used for hub styling and for route-analysis destinations.

### Primary

**Primary** is the default network view. It shows the full network without a selected route overlay. Clicking an airport from this view automatically switches to **Shortest** and selects a path, so the first click immediately provides a route to inspect.

### Shortest

**Shortest** finds a path from the selected airport to its nearest detected hub, minimizing the number of route legs (stops), not the total geographic distance.

A multi-source breadth-first search (BFS), seeded with all detected hubs, is run once when route analysis is built. It records the next airport toward the nearest hub for every reachable airport. The path can then be reconstructed by following those recorded next steps.

This avoids running a new graph search every time the pointer moves.

### Longest

**Longest** searches for a long simple path from the selected airport to a hub, without repeating airports in the path. It uses a bounded depth-first search (DFS), prioritizes higher-degree neighbors, and caches the result for each starting airport.

The search has explicit limits on expansions, path depth, branching, and stack size to keep the computation bounded. If it does not find a better candidate, it falls back to the shortest path.

**The result is a long path found by a bounded heuristic search, not a guaranteed mathematically longest path.** Finding an exact longest simple path is computationally expensive on general graphs.

### Reading the path tooltip

When **Shortest** or **Longest** is active, the tooltip can show:

- The selected airport and its location.
- Whether it is an automatically detected major hub.
- The number of route legs (shown as stops).
- The destination hub.
- The summed great-circle distance in kilometres.
- The ordered airport-code/name sequence that makes up the path.

The tooltip is positioned to reduce overlap with the highlighted route and can scroll when the route list is longer than the available space.

## Interaction guide

| Action | Result |
|---|---|
| Hover over an airport | Shows airport details and the active route information, when a route mode is selected. |
| Click an airport | Pins the airport and keeps its selected path highlighted. From Primary, the first click switches to Shortest. |
| Click another airport | Changes the pinned airport and selected path. |
| Click empty space | Clears the pinned selection and route highlight. |
| Drag the network | Pans the view. |
| Scroll the mouse wheel | Zooms around the pointer position. |
| Use `+` / `−` | Zooms in or out around the center of the view. |
| Select **Reset** | Restores the default pan and zoom. |
| Select **Primary**, **Shortest**, or **Longest** | Changes the route-analysis mode. |

The tooltip is an overlay above the Canvas. Scrolling over the tooltip scrolls its contents rather than zooming the network.

## Rendering and performance

The network is rendered with the browser's **Canvas 2D API**, while React manages the interface, component lifecycle, and tooltip. D3 is used for force simulation, data parsing, and spatial indexing; it is not used to create or update an SVG element for every airport or route.

This rendering choice is useful for a dense network with many nodes and edges, where maintaining a separate DOM/SVG element for every mark can become expensive.

Performance-conscious implementation details include:

- **One force simulation per loaded dataset.** The simulation is created when the data is loaded and stopped during cleanup.
- **Canvas drawing.** The links and nodes are drawn in batches rather than represented as thousands of individual DOM elements.
- **Cached route analysis.** The adjacency map, hub set, shortest-path tree, and airport lookup map are built once per dataset.
- **Precomputed route distances.** Haversine distance for each route is calculated during parsing, not during animation.
- **On-demand path totals.** The distance sum is calculated for the selected route tooltip rather than on every simulation tick.
- **Quadtree hover lookup.** A `d3-quadtree` spatial index is rebuilt when simulation positions change. Pointer movement queries that index instead of scanning every airport.
- **Pointer-event throttling.** Hover processing is scheduled with `requestAnimationFrame` so multiple pointer events in one frame do not trigger repeated hit tests.
- **Independent pan and zoom.** Navigation updates the Canvas transform and redraws the scene without restarting the force simulation.
- **Responsive sizing.** A reusable `ResizeObserver` hook measures the chart container. The Canvas backing resolution accounts for device pixel ratio, capped at 2.
- **Bounded longest-path search.** The DFS has strict work limits and caches its result by starting airport.

These are implementation choices intended to keep interaction responsive. No formal performance benchmark is included in this repository, so actual frame rates will depend on the dataset, browser, device, and display resolution.

## Technology stack

- [React](https://react.dev/) — application structure, UI state, and lifecycle.
- [Vite](https://vite.dev/) — development server and production bundling.
- [D3 Force](https://github.com/d3/d3-force) — force-directed network simulation.
- [D3 DSV](https://github.com/d3/d3-dsv) — parsing OpenFlights' CSV-style data.
- [D3 Quadtree](https://github.com/d3/d3-quadtree) — spatial lookup for airport hover detection.
- HTML Canvas 2D — network rendering.

## Run locally

### Requirements

- Node.js with npm.
- Internet access when the application loads the OpenFlights datasets.

### Install dependencies

From the project directory (the directory containing `package.json`):

```bash
npm.cmd install
```

### Start the development server

```bash
npm.cmd run dev
```

Vite prints the local development URL in the terminal.

### Create and preview a production build

```bash
npm.cmd run build
npm.cmd run preview
```

### Lint

```bash
npm.cmd run lint
```

The `npm.cmd` commands above follow the Windows command convention used for this project. On macOS or Linux, use the equivalent `npm` command.

## Project structure

```text
performance/
├── public/
│   ├── favicon.svg
│   └── icons.svg
├── src/
│   ├── assets/
│   ├── components/
│   │   ├── ChartWrapper/
│   │   │   ├── ChartWrapper.jsx
│   │   │   └── ChartWrapper.css
│   │   ├── NetworkCanvas/
│   │   │   ├── NetworkCanvas.jsx
│   │   │   └── NetworkCanvas.css
│   │   └── Tooltip/
│   │       ├── Tooltip.jsx
│   │       └── Tooltip.css
│   ├── hooks/
│   │   └── useDimensions.js
│   ├── styles/
│   │   └── global.css
│   ├── utils/
│   │   ├── distance.js
│   │   ├── openFlightsParser.js
│   │   └── routeAnalysis.js
│   ├── App.jsx
│   ├── App.css
│   ├── index.css
│   └── main.jsx
├── index.html
├── package.json
├── package-lock.json
└── vite.config.js
```

### Main modules

- `src/utils/openFlightsParser.js` downloads, parses, validates, joins, and filters the OpenFlights data. It attaches a `distanceKm` value to every valid route.
- `src/utils/distance.js` contains the Haversine great-circle distance function.
- `src/utils/routeAnalysis.js` builds the graph adjacency data, identifies hubs, and provides shortest- and bounded-longest-path functions.
- `src/components/NetworkCanvas/NetworkCanvas.jsx` owns the force simulation, Canvas drawing, spatial index, route selection, pan/zoom, and pointer interactions.
- `src/components/Tooltip/Tooltip.jsx` displays airport and route details, including the total path distance.
- `src/hooks/useDimensions.js` observes the chart container and reports its dimensions.
- `src/components/ChartWrapper/ChartWrapper.jsx` connects the measured container to the Canvas visualization.
- `src/App.jsx` handles data loading, loading/error states, page content, and the data-source credit.

## Limitations and interpretation

- OpenFlights data is an external dataset. Its coverage, completeness, and accuracy depend on the source and may change over time.
- The application requires network access to fetch the data when it starts.
- Route connections are treated as undirected for graph traversal, even though source route records describe a source and destination.
- The shortest path minimizes the number of legs to a nearest detected hub; it does **not** minimize kilometres.
- The longest mode is a bounded heuristic search and does not guarantee the globally longest possible path.
- Distances are spherical great-circle estimates between airport coordinates. They are not actual flight-track distances, travel times, or operating distances.
- The force-directed layout is designed to show connectivity, not geographic position.
- Airports without any route incidence are excluded; connected components that do not reach a detected hub can still remain visible.

## Deployment

GitHub Pages deployment is intentionally not configured in this project. Deployment and hosting setup are left to the project owner.
