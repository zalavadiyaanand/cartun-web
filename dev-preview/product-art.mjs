// High-craft Studio Product & Character Mockup SVG Generator
// Renders realistic Desk Mats (with keyboard/mouse), Phone Cases (with triple-camera module & MagSafe),
// Woven Jacquard Blankets (with folds & fringe), and Hero/Editorial compositions.

function characterMotif(character, cx, cy, scale = 1) {
  if (character === 'snoopy') {
    // Classic Beagle profile + Red Doghouse motif
    return `
      <g transform="translate(${cx},${cy}) scale(${scale})">
        <!-- Red Doghouse roof & frame -->
        <polygon points="-70,15 0,-42 70,15" fill="#D62828" stroke="#111111" stroke-width="3.5"/>
        <rect x="-54" y="15" width="108" height="65" fill="#D62828" stroke="#111111" stroke-width="3.5"/>
        <path d="M-22,80 L-22,42 A22,22 0 0,1 22,42 L22,80 Z" fill="#111111"/>
        <!-- Snoopy lying on roof -->
        <ellipse cx="-6" cy="-46" rx="28" ry="12" fill="#FFFFFF" stroke="#111111" stroke-width="3"/>
        <circle cx="-30" cy="-54" r="14" fill="#FFFFFF" stroke="#111111" stroke-width="3"/>
        <ellipse cx="-42" cy="-52" rx="8" ry="5" fill="#FFFFFF" stroke="#111111" stroke-width="2.5"/>
        <circle cx="-49" cy="-54" r="3.5" fill="#111111"/>
        <ellipse cx="-24" cy="-46" rx="5" ry="9" fill="#111111"/>
        <rect x="18" y="-50" width="14" height="5" fill="#111111" rx="2"/>
        <!-- Woodstock -->
        <circle cx="38" cy="-48" r="6" fill="#F5D547" stroke="#111111" stroke-width="2"/>
        <polygon points="43,-49 50,-51 44,-45" fill="#F5D547" stroke="#111111" stroke-width="1.5"/>
      </g>`;
  }
  if (character === 'pokemon') {
    // Classic Pokéball + Lightning Bolt + Retro Kanto Grid
    return `
      <g transform="translate(${cx},${cy}) scale(${scale})">
        <!-- Electric Aura -->
        <polygon points="-85,-20 -55,-32 -65,-8 -40,-15 -68,14 -58,-4" fill="#FFCB05" stroke="#111111" stroke-width="2.5"/>
        <polygon points="85,-25 55,-35 65,-10 42,-16 68,12 58,-5" fill="#FFCB05" stroke="#111111" stroke-width="2.5"/>
        <!-- Pokeball -->
        <circle cx="0" cy="0" r="54" fill="#FFFFFF" stroke="#111111" stroke-width="4"/>
        <path d="M-54,0 A54,54 0 0,1 54,0 Z" fill="#E3350D" stroke="#111111" stroke-width="4"/>
        <rect x="-54" y="-6" width="108" height="12" fill="#111111"/>
        <circle cx="0" cy="0" r="17" fill="#FFFFFF" stroke="#111111" stroke-width="4"/>
        <circle cx="0" cy="0" r="8" fill="#FFFFFF" stroke="#111111" stroke-width="2.5"/>
      </g>`;
  }
  // Mickey Mouse classic silhouette + vintage animation frame
  return `
    <g transform="translate(${cx},${cy}) scale(${scale})">
      <circle cx="-42" cy="-42" r="26" fill="#111111"/>
      <circle cx="42" cy="-42" r="26" fill="#111111"/>
      <circle cx="0" cy="4" r="44" fill="#111111"/>
      <!-- Classic red shorts accent bar -->
      <rect x="-38" y="56" width="76" height="22" rx="4" fill="#D91E2A" stroke="#111111" stroke-width="3"/>
      <ellipse cx="-14" cy="67" rx="5" ry="7" fill="#FAF6EE"/>
      <ellipse cx="14" cy="67" rx="5" ry="7" fill="#FAF6EE"/>
    </g>`;
}

function getPalette(key) {
  if (key.includes('pokemon')) {
    return { char: 'pokemon', bg: '#FFF9E2', card: '#F4F4F4', accent: '#2A75BB', secondary: '#FFCB05', dark: '#111111' };
  }
  if (key.includes('mickey')) {
    return { char: 'mickey', bg: '#FAF6EE', card: '#F4F4F4', accent: '#D91E2A', secondary: '#111111', dark: '#111111' };
  }
  return { char: 'snoopy', bg: '#F7F3E9', card: '#F4F4F4', accent: '#D62828', secondary: '#F5D547', dark: '#111111' };
}

export function renderProductSvg(name) {
  const pal = getPalette(name);
  const isAlt = name.includes('-2');

  // 1. DESK MAT PRODUCT PHOTO
  if (name.includes('desk-mat')) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800">
      <defs>
        <filter id="shadow" x="-10%" y="-10%" width="125%" height="125%">
          <feDropShadow dx="0" dy="14" stdDeviation="14" flood-color="#000000" flood-opacity="0.14"/>
        </filter>
      </defs>
      <rect width="800" height="800" fill="${isAlt ? '#EFECE6' : '#F4F4F4'}"/>
      <!-- Desk surface grain -->
      <line x1="0" y1="620" x2="800" y2="620" stroke="#E0DDD6" stroke-width="2"/>
      <!-- Stitched-Edge Desk Mat -->
      <g filter="url(#shadow)" transform="${isAlt ? 'rotate(-3 400 400)' : ''}">
        <rect x="65" y="210" width="670" height="380" rx="10" fill="${pal.bg}" stroke="#111111" stroke-width="4"/>
        <rect x="75" y="220" width="650" height="360" rx="6" fill="none" stroke="${pal.accent}" stroke-width="2" stroke-dasharray="6 4"/>
        <!-- Character Art on Right Side of Mat -->
        ${characterMotif(pal.char, 545, 405, 1.15)}
        <!-- Comic Panel Grid Lines on Left -->
        <rect x="105" y="250" width="290" height="140" fill="#FFFFFF" fill-opacity="0.7" stroke="#111111" stroke-width="2"/>
        <text x="125" y="285" font-family="sans-serif" font-size="16" font-weight="700" fill="#111111" letter-spacing="2">${pal.char.toUpperCase()} EDITION</text>
        <text x="125" y="310" font-family="sans-serif" font-size="12" fill="#555555">900 × 400 × 4MM NEOPRENE</text>
      </g>
      <!-- Realistic 65% Mechanical Keyboard resting on Mat -->
      <g filter="url(#shadow)">
        <rect x="120" y="310" width="320" height="135" rx="6" fill="#1E1E1E" stroke="#111111" stroke-width="2"/>
        <!-- Keycaps rows -->
        <g fill="#F8F8F8">
          <rect x="132" y="324" width="22" height="20" rx="2"/><rect x="158" y="324" width="22" height="20" rx="2"/><rect x="184" y="324" width="22" height="20" rx="2"/><rect x="210" y="324" width="22" height="20" rx="2"/><rect x="236" y="324" width="22" height="20" rx="2"/><rect x="262" y="324" width="22" height="20" rx="2"/><rect x="288" y="324" width="22" height="20" rx="2"/><rect x="314" y="324" width="22" height="20" rx="2"/><rect x="340" y="324" width="22" height="20" rx="2"/><rect x="366" y="324" width="22" height="20" rx="2"/><rect x="392" y="324" width="34" height="20" rx="2" fill="${pal.accent}"/>
          <rect x="132" y="350" width="30" height="20" rx="2"/><rect x="166" y="350" width="22" height="20" rx="2"/><rect x="192" y="350" width="22" height="20" rx="2"/><rect x="218" y="350" width="22" height="20" rx="2"/><rect x="244" y="350" width="22" height="20" rx="2"/><rect x="270" y="350" width="22" height="20" rx="2"/><rect x="296" y="350" width="22" height="20" rx="2"/><rect x="322" y="350" width="22" height="20" rx="2"/><rect x="348" y="350" width="22" height="20" rx="2"/><rect x="374" y="350" width="52" height="20" rx="2"/>
          <rect x="132" y="376" width="40" height="20" rx="2"/><rect x="176" y="376" width="22" height="20" rx="2"/><rect x="202" y="376" width="22" height="20" rx="2"/><rect x="228" y="376" width="22" height="20" rx="2"/><rect x="254" y="376" width="22" height="20" rx="2"/><rect x="280" y="376" width="22" height="20" rx="2"/><rect x="306" y="376" width="22" height="20" rx="2"/><rect x="332" y="376" width="22" height="20" rx="2"/><rect x="358" y="376" width="68" height="20" rx="2"/>
          <rect x="132" y="402" width="28" height="20" rx="2"/><rect x="164" y="402" width="28" height="20" rx="2"/><rect x="196" y="402" width="128" height="20" rx="2"/><rect x="328" y="402" width="28" height="20" rx="2"/><rect x="360" y="402" width="28" height="20" rx="2"/><rect x="392" y="402" width="34" height="20" rx="2" fill="${pal.secondary}"/>
        </g>
      </g>
      <!-- Wireless Mouse -->
      <g filter="url(#shadow)">
        <rect x="470" y="470" width="56" height="92" rx="26" fill="#FFFFFF" stroke="#111111" stroke-width="2.5"/>
        <line x1="498" y1="470" x2="498" y2="508" stroke="#111111" stroke-width="1.5"/>
        <rect x="495" y="482" width="6" height="14" rx="3" fill="#111111"/>
      </g>
    </svg>`;
  }

  // 2. PHONE CASE PRODUCT PHOTO
  if (name.includes('phone-case')) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800">
      <defs>
        <filter id="shadow" x="-15%" y="-15%" width="140%" height="140%">
          <feDropShadow dx="12" dy="20" stdDeviation="18" flood-color="#000000" flood-opacity="0.18"/>
        </filter>
      </defs>
      <rect width="800" height="800" fill="${isAlt ? '#EAEAEA' : '#F4F4F4'}"/>
      <!-- Studio Pedestal Shadow -->
      <ellipse cx="400" cy="690" rx="160" ry="18" fill="#000000" opacity="0.1"/>
      <!-- iPhone Case Body -->
      <g filter="url(#shadow)" transform="${isAlt ? 'rotate(6 400 400)' : 'rotate(-4 400 400)'}">
        <!-- Outer Bumper -->
        <rect x="255" y="105" width="290" height="580" rx="44" fill="#1A1A1A"/>
        <!-- Inner Printed Backplate -->
        <rect x="265" y="115" width="270" height="560" rx="36" fill="${pal.bg}" stroke="#111111" stroke-width="2"/>
        <!-- MagSafe Subtle Ring -->
        <circle cx="400" cy="410" r="78" fill="none" stroke="#111111" stroke-width="2" stroke-opacity="0.12"/>
        <!-- Triple Camera Module -->
        <rect x="282" y="132" width="112" height="112" rx="24" fill="#111111" stroke="#333333" stroke-width="2"/>
        <circle cx="314" cy="164" r="19" fill="#222222" stroke="#444444" stroke-width="2"/><circle cx="314" cy="164" r="9" fill="#0B132B"/>
        <circle cx="314" cy="212" r="19" fill="#222222" stroke="#444444" stroke-width="2"/><circle cx="314" cy="212" r="9" fill="#0B132B"/>
        <circle cx="362" cy="188" r="19" fill="#222222" stroke="#444444" stroke-width="2"/><circle cx="362" cy="188" r="9" fill="#0B132B"/>
        <circle cx="362" cy="152" r="6" fill="#F5E6CA"/>
        <!-- Character Artwork on Case -->
        ${characterMotif(pal.char, 400, 445, 1.15)}
        <!-- Brand Stamp -->
        <text x="400" y="638" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" letter-spacing="3" fill="#111111">INK &amp; PANEL</text>
      </g>
    </svg>`;
  }

  // 3. WOVEN BLANKET PRODUCT PHOTO
  if (name.includes('blanket')) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800">
      <defs>
        <filter id="shadow" x="-15%" y="-15%" width="135%" height="135%">
          <feDropShadow dx="0" dy="18" stdDeviation="16" flood-color="#000000" flood-opacity="0.16"/>
        </filter>
        <pattern id="weave" width="8" height="8" patternUnits="userSpaceOnUse">
          <path d="M 0 4 L 8 4 M 4 0 L 4 8" stroke="#000000" stroke-opacity="0.06" stroke-width="1"/>
        </pattern>
      </defs>
      <rect width="800" height="800" fill="${isAlt ? '#ECEAE4' : '#F4F4F4'}"/>
      <!-- Folded Blanket Stack -->
      <g filter="url(#shadow)">
        <!-- Bottom Fold Layer -->
        <rect x="145" y="485" width="510" height="125" rx="14" fill="${pal.accent}" stroke="#111111" stroke-width="3"/>
        <rect x="145" y="485" width="510" height="125" rx="14" fill="url(#weave)"/>
        <!-- Middle Fold Layer -->
        <rect x="135" y="340" width="530" height="160" rx="14" fill="#111111"/>
        <rect x="140" y="345" width="520" height="150" rx="12" fill="${pal.secondary}"/>
        <rect x="140" y="345" width="520" height="150" rx="12" fill="url(#weave)"/>
        <!-- Top Hero Blanket Face -->
        <rect x="125" y="160" width="550" height="240" rx="14" fill="${pal.bg}" stroke="#111111" stroke-width="3.5"/>
        <rect x="145" y="180" width="510" height="200" rx="8" fill="none" stroke="${pal.accent}" stroke-width="3"/>
        <rect x="125" y="160" width="550" height="240" rx="14" fill="url(#weave)"/>
        <!-- Character Jacquard Motif -->
        ${characterMotif(pal.char, 400, 280, 1.1)}
        <!-- Woven Fringe Tassels along bottom -->
        <g stroke="#D8D2C5" stroke-width="4" stroke-linecap="round">
          <line x1="170" y1="612" x2="170" y2="650"/><line x1="195" y1="612" x2="195" y2="652"/><line x1="220" y1="612" x2="220" y2="648"/>
          <line x1="245" y1="612" x2="245" y2="654"/><line x1="270" y1="612" x2="270" y2="650"/><line x1="295" y1="612" x2="295" y2="652"/>
          <line x1="320" y1="612" x2="320" y2="648"/><line x1="345" y1="612" x2="345" y2="654"/><line x1="370" y1="612" x2="370" y2="650"/>
          <line x1="395" y1="612" x2="395" y2="652"/><line x1="420" y1="612" x2="420" y2="648"/><line x1="445" y1="612" x2="445" y2="654"/>
          <line x1="470" y1="612" x2="470" y2="650"/><line x1="495" y1="612" x2="495" y2="652"/><line x1="520" y1="612" x2="520" y2="648"/>
          <line x1="545" y1="612" x2="545" y2="654"/><line x1="570" y1="612" x2="570" y2="650"/><line x1="595" y1="612" x2="595" y2="652"/>
          <line x1="620" y1="612" x2="620" y2="648"/>
        </g>
      </g>
    </svg>`;
  }

  // 4. HERO / EDITORIAL WIDE COMPOSITIONS (16:9)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 720">
    <defs>
      <filter id="shadow" x="-10%" y="-10%" width="125%" height="125%">
        <feDropShadow dx="0" dy="16" stdDeviation="16" flood-color="#000000" flood-opacity="0.16"/>
      </filter>
    </defs>
    <rect width="1200" height="720" fill="${pal.bg}"/>
    <!-- Architectural Studio Grid -->
    <line x1="0" y1="540" x2="1200" y2="540" stroke="#111111" stroke-width="2" stroke-opacity="0.15"/>
    <!-- Desk Mat + Keyboard Setup -->
    <g filter="url(#shadow)">
      <rect x="110" y="190" width="620" height="330" rx="10" fill="#FFFFFF" stroke="#111111" stroke-width="4"/>
      <rect x="122" y="202" width="596" height="306" rx="6" fill="none" stroke="${pal.accent}" stroke-width="2" stroke-dasharray="6 4"/>
      ${characterMotif(pal.char, 540, 355, 1.25)}
      <rect x="155" y="280" width="240" height="105" rx="6" fill="#1A1A1A"/>
      <rect x="165" y="292" width="220" height="80" rx="3" fill="#F5F5F5" fill-opacity="0.9"/>
    </g>
    <!-- Matching Phone Case Standing Right -->
    <g filter="url(#shadow)" transform="rotate(5 920 380)">
      <rect x="810" y="140" width="220" height="440" rx="34" fill="#111111"/>
      <rect x="818" y="148" width="204" height="424" rx="28" fill="${pal.bg}"/>
      <rect x="832" y="162" width="84" height="84" rx="18" fill="#111111"/>
      ${characterMotif(pal.char, 920, 390, 0.85)}
    </g>
  </svg>`;
}
