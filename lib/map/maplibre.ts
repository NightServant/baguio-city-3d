// MapLibre, with its worker file named once. Version 6 is ES modules only and can't find its own worker inside a bundle:
// the bundler has to see this URL to ship the file. Everything that creates a map, marker or popup imports from here;
// types come from "maplibre-gl".
import { setWorkerUrl } from "maplibre-gl";

setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).toString());

export * from "maplibre-gl";
