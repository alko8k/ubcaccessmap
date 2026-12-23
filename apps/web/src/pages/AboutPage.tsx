import { useDocumentTitle } from "../lib/useDocumentTitle.ts";

export function AboutPage() {
  useDocumentTitle("About");
  return (
    <main className="page prose">
      <h1>A washroom map that puts access facts first</h1>
      <p className="lede">
        A student-built campus directory for finding a washroom when you need one, with
        accessibility facts kept separate from community taste.
      </p>
      <p>
        This project is not affiliated with, endorsed by, or maintained by the University of
        British Columbia. Building footprints come from UBC Campus and Community Planning open
        data, released under the Public Domain Dedication and License v1.0.
      </p>
      <p>
        We acknowledge that UBC Vancouver is located on the traditional, ancestral, and unceded
        territory of the xʷməθkʷəy̓əm (Musqueam) people.
      </p>
      <h2>How ranking works</h2>
      <p>
        Verified UBC emails can rate cleanliness, privacy, availability, and overall experience.
        Those scores are combined with a Bayesian prior so one 5-star vote cannot create an S
        rank. Accessibility fields are never inferred from popularity.
      </p>
      <h2>Privacy</h2>
      <p>
        We store a hashed magic-link token and a session cookie. Display names are generated from
        the email local part. Student numbers and ID images are not collected. Email verification
        shows affiliation with an allowed UBC domain; it does not prove current enrolment.
      </p>
      <h2>Credits</h2>
      <p>
        Building data © UBC Campus and Community Planning, PDDL 1.0. Map tiles © OpenFreeMap,
        OpenMapTiles, and OpenStreetMap contributors.
      </p>
      <p>
        In the 3D campus, building outlines, paths, and street furniture come from{" "}
        <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> (ODbL).
        Roof and tree heights are measured from Natural Resources Canada’s 2016{" "}
        <a href="https://registry.opendata.aws/canelevation-pointcloud/">CanElevation LiDAR</a>, which
        contains information licensed under the{" "}
        <a href="https://open.canada.ca/en/open-government-licence-canada">Open Government Licence – Canada</a>.
        Paving, planting, and tree species come from{" "}
        <a href="https://github.com/UBCGeodata/ubc-geospatial-opendata">UBC Geodata</a>, and the
        mountains from <a href="https://registry.opendata.aws/terrain-tiles/">Terrain Tiles</a>. Live
        weather comes from <a href="https://open-meteo.com/">Open-Meteo</a> (CC BY 4.0).
        The person is built from <a href="http://www.makehumancommunity.org/">MakeHuman</a> assets
        (CC0). The walking and running data used in this project was obtained from mocap.cs.cmu.edu.
        The database was created with funding from NSF EIA-0196217.
      </p>
      <p>
        Building colours and windows are matched to photos by eye, so details differ from the real
        thing, and the ground is flat even where campus slopes. Routes avoid stairs that are on
        OpenStreetMap, but they don’t account for slopes or anything unmapped.
      </p>
    </main>
  );
}
