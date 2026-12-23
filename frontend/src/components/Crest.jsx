import React, { createContext, useContext, useState } from 'react';
import { searchable } from '../utils';

export const ThemeContext = createContext('light');

// Twice the drawn size, so crests stay sharp on phone screens.
const crestUrl = (id, folder, size) =>
  `https://a.espncdn.com/combiner/i?img=/i/teamlogos/soccer/${folder}/${id}.png&w=${size * 2}&h=${size * 2}`;

const initials = (name) => {
  const words = searchable(name).toUpperCase().match(/[\p{L}\p{N}]+/gu) ?? ['?'];
  const main = words.filter((w) => !/^(FC|CF|SC|AC|AFC|CD|UD|SV|VV|FK|SK|THE|DE|\d+)$/.test(w));
  const use = main.length ? main : words;
  return use.length > 1 ? use[0][0] + use[1][0] : use[0].slice(0, 2);
};

// Always the same colour for the same club.
const hue = (name) => [...name].reduce((h, c) => (h * 31 + c.codePointAt(0)) % 360, 7);

// Club badge, decorative because the name is always beside it. Falls back from the dark
// version to the normal one, then to a shield with the club's initials.
const Crest = ({ team, size = 24 }) => {
  const dark = useContext(ThemeContext) === 'dark';
  const [broken, setBroken] = useState({});
  const folder = [dark && '500-dark', '500'].find((f) => f && !broken[f]);

  if (team.crest && folder) {
    return (
      <img
        className="crest"
        src={crestUrl(team.crest, folder, size)}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        onError={() => setBroken((b) => ({ ...b, [folder]: true }))}
      />
    );
  }
  return (
    <svg className="crest" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d="M12 1.5 21 4v8.2c0 5-3.7 8.4-9 10.3-5.3-1.9-9-5.3-9-10.3V4z" fill={`hsl(${hue(team.name)} 42% 36%)`} />
      <text x="12" y="14.8" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#fff">{initials(team.name)}</text>
    </svg>
  );
};

export default Crest;
