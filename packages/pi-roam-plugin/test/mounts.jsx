import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { AppearanceSettings, HostedCourses, HostedRoot } from "dojo-client/uix.js";
import "dojo-client/uix.css";

function Courses({ name }) {
  const [mode, setMode] = useState("light");
  const [value, navigate] = useState("/");
  const [settings, show] = useState(false);
  const href = path => "/" + name + path;
  return <section aria-label={name}>
    <HostedRoot appearance={{ mode, setMode }}>
      {settings ? <div className="bg-(--panel) p-5"><AppearanceSettings /></div> : <HostedCourses host={{
        brand: name, href, asset: href,
        request: (path, init) => fetch(href(path), init),
        route: { value, go: navigate, replace: navigate },
        user: { name, openSettings: () => show(true) },
      }} />}
    </HostedRoot>
  </section>;
}

for (const name of ["Ada", "Grace"]) createRoot(document.getElementById(name)).render(<Courses name={name} />);
