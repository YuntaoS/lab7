// ==========================================================
// IMPORTS
// ==========================================================
import mapboxgl from "https://cdn.jsdelivr.net/npm/mapbox-gl@2.15.0/+esm";
import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm";


// ==========================================================
// MAPBOX ACCESS TOKEN
// ==========================================================
mapboxgl.accessToken =
  "pk.eyJ1IjoieXVudGFvcyIsImEiOiJjbWkxZGlyaG0waG04MmtxMThmZnhyNGpoIn0.bou98ZYpWrKatGac4uWmMA";


// ==========================================================
// CREATE MAP
// ==========================================================
const map = new mapboxgl.Map({
  container: "map",
  style: "mapbox://styles/mapbox/streets-v12",
  center: [-71.09415, 42.36027], // Boston
  zoom: 12,
  minZoom: 5,
  maxZoom: 18,
});


// ==========================================================
// SVG OVERLAY + PROJECTOR
// ==========================================================
const svg = d3.select("#map").select("svg");

// Convert latitude/longitude → pixel coordinates
function getCoords(station) {
  const point = new mapboxgl.LngLat(+station.lon, +station.lat);
  const { x, y } = map.project(point);
  return { cx: x, cy: y };
}


// ==========================================================
// EVERYTHING INSIDE map.on("load")
// ==========================================================
map.on("load", async () => {
  console.log("Map fully loaded.");

  // ------------------------------------------------------
  // STEP 2 — Boston Bike Lanes
  // ------------------------------------------------------
  map.addSource("boston_bike_lanes", {
    type: "geojson",
    data:
      "https://bostonopendata-boston.opendata.arcgis.com/datasets/boston::existing-bike-network-2022.geojson",
  });

  map.addLayer({
    id: "boston-bike-lanes",
    type: "line",
    source: "boston_bike_lanes",
    paint: {
      "line-color": "#32D400",
      "line-width": 3,
      "line-opacity": 0.6,
    },
  });

  // （Cambridge 的 404 其实无伤大雅，你可以先不管或先注释掉）
  // ------------------------------------------------------
  // STEP 3.1 — 加载站点数据（Bluebikes GBFS）
  // ------------------------------------------------------
  const stationURL =
    "https://gbfs.bluebikes.com/gbfs/en/station_information.json";

  const stationData = await d3.json(stationURL);
  let stations = stationData.data.stations;
  console.log("Stations loaded:", stations);

  // ------------------------------------------------------
  // STEP 3.3 — 画出所有站点（默认半径 5，保证一定可见）
  // ------------------------------------------------------
  const circles = svg
    .selectAll("circle")
  .data(stations)
  .enter()
  .append("circle")
  .attr("r", 5) // 先给默认半径，后面再用 radiusScale 更新
  .attr("fill", "steelblue")
  .attr("stroke", "white")
  .attr("stroke-width", 1)
  .attr("opacity", 0.85)
  .each(function (d) {
    // 给每个圆加一个 <title>，浏览器会在 hover 时显示
    d3.select(this)
      .append("title")
      .text(`${d.totalTraffic ?? 0} trips (${d.departures ?? 0} departures)`);
  });

  // 把圆点位置和地图对齐
  function updatePositions() {
    circles
      .attr("cx", (d) => getCoords(d).cx)
      .attr("cy", (d) => getCoords(d).cy);
  }

  updatePositions();

  map.on("move", updatePositions);
  map.on("zoom", updatePositions);
  map.on("resize", updatePositions);
  map.on("moveend", updatePositions);

  // ------------------------------------------------------
  // STEP 4 — 加载 traffic CSV，按流量调整半径
  // ------------------------------------------------------
  try {
    const tripsURL =
      "https://dsc106.com/labs/lab07/data/bluebikes-traffic-2024-03.csv";

    const trips = await d3.csv(tripsURL);
    console.log("Trips loaded:", trips);

    // departures: key = start_station_id, value = count
    const departures = d3.rollup(
      trips,
      (v) => v.length,
      (d) => d.start_station_id
    );

    // 把总 traffic 映射到 station 对象上（用 short_name 对应 start_station_id）
    stations = stations.map((station) => {
      const id = station.short_name;           // Bluebikes code，如 A32000
      station.departures = departures.get(id) ?? 0;
      station.totalTraffic = station.departures; // 先只用 departures，当作总量
      return station;
    });

    console.log("Stations with traffic:", stations);

    // 建立 sqrt scale，保证面积跟 traffic 成正比
    const radiusScale = d3
      .scaleSqrt()
      .domain([0, d3.max(stations, (d) => d.totalTraffic)])
      .range([3, 25]);

    // 用更新后的 stations 数据重新绑定 & 调整半径
    circles
      .data(stations)
      .attr("r", (d) => radiusScale(d.totalTraffic));

    console.log("Step 4 complete: circles resized by traffic.");
  } catch (err) {
    console.error("Error loading trips CSV:", err);
    // 如果 CSV 挂了，至少还有默认半径 5 的蓝点
  }
});
