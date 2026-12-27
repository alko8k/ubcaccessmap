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
        You can use the map without an account. If you sign in, we store your UBC email address, a
        display name made from the part before the @, and when you last signed in. We also keep
        the votes, reports and washrooms you send, linked to your account. Reports and new
        washrooms are emailed to the site’s admins. Other visitors see only the combined ranks,
        never who voted.
      </p>
      <p>
        Sign-in links and sessions are stored only in hashed form, and one cookie keeps you signed
        in. To limit abuse, we keep short-lived counts tied to a hashed email, network address or
        account. Vercel Web Analytics counts page visits, without your searches or sign-in pages.
        The site runs on Vercel and Supabase, and sends email through Resend.
      </p>
      <p>
        Student numbers and ID images are not collected. Email verification shows affiliation with
        an allowed UBC domain; it does not prove current enrolment.
      </p>
      <h2>Credits</h2>
      <p>
        Building data © UBC Campus and Community Planning, PDDL 1.0. Many washrooms come from UBC’s
        Inclusive Washrooms map. Building hours come from UBC Learning Spaces, UBC Library and
        individual venues. Map tiles © OpenFreeMap,
        OpenMapTiles, and OpenStreetMap contributors.
      </p>
    </main>
  );
}
