const paths = {
 home:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 11h18m-14 4h3m4 0h3"/>',
 pen:'<path d="m13 6 5 5M3 21l5-1L21 7a2.2 2.2 0 0 0-4-4L4 16z"/>',
 cards:'<rect x="5" y="8" width="15" height="13" rx="2"/><path d="M3 15V5a2 2 0 0 1 2-2h11m-7 9h7m-7 4h4"/>',
 book:'<path d="M3 4c4-1 6 0 9 2 3-2 5-3 9-2v15c-4-1-6 0-9 2-3-2-5-3-9-2zM12 6v15"/>',
 chart:'<path d="M3 3v17h18M7 16v-4m5 4V7m5 9v-6"/>',
 settings:'<path d="M4 6h6m5 0h5M4 12h10m5 0h1M4 18h2m5 0h9"/><circle cx="12.5" cy="6" r="2.5"/><circle cx="16.5" cy="12" r="2.5"/><circle cx="8.5" cy="18" r="2.5"/>',
 user:'<circle cx="12" cy="8" r="3.4"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>',
 shield:'<path d="m12 2 8 3v6c0 5-3.5 8.4-8 11-4.5-2.6-8-6-8-11V5z"/><path d="m8.5 12 2 2 4.5-5"/>',
 arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>', right:'<path d="m9 5 7 7-7 7"/>', down:'<path d="m5 9 7 7 7-7"/>', external:'<path d="M14 4h6v6m0-6L10 14m0-10H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
 target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 check:'<path d="m4 12 5 5L20 6"/>', bolt:'<path d="m13 2-9 12h7l-1 8 10-13h-7z"/>',
 flag:'<path d="M5 22V3c4-3 9 3 14 0v10c-5 3-10-3-14 0"/>',
 speaker:'<path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
 layers:'<path d="m12 3 10 5-10 5L2 8zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
 close:'<path d="m5 5 14 14M5 19 19 5"/>', menu:'<path d="M3 6h18M3 12h18M3 18h18"/>', lock:'<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
 upload:'<path d="M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5"/>', download:'<path d="M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4"/>',
 circle:'<circle cx="12" cy="12" r="9"/>', info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v1"/>',
 list:'<path d="M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1"/>', repeat:'<path d="M4 10a8 8 0 0 1 14-5l2 2m0-5v5h-5M20 14a8 8 0 0 1-14 5l-2-2m0 5v-5h5"/>',
 eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
 pause:'<path d="M8 4v16M16 4v16"/>', map:'<path d="m2 6 7-3 6 3 7-3v15l-7 3-6-3-7 3zM9 3v15m6-12v15"/>',
 search:'<circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/>', bookmark:'<path d="M5 3h14v18l-7-5-7 5z"/>',
 cap:'<path d="m2 8 10-5 10 5-10 5zM6 10v6c4 3 8 3 12 0v-6m4-2v7"/>', play:'<path d="m6 4 14 8-14 8z"/>', history:'<path d="M3 6v5h5M3 11a9 9 0 1 1 2 7"/><path d="M12 7v5l3 2"/>'
};
export function icon(name, size = 20) {
 return '<svg class="icon" aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+(paths[name] || paths.circle)+'</svg>';
}

// A small, decorative open notebook. All shapes are local so the first screen
// and the offline screen render identically without fetching any artwork.
export const studyMark = `<svg aria-hidden="true" focusable="false" class="study-mark" viewBox="0 0 280 280" fill="none">
  <circle cx="141" cy="142" r="114" stroke="#bee4cd" stroke-opacity=".2"/>
  <circle cx="141" cy="142" r="94" fill="#90d2b7" fill-opacity=".1"/>
  <circle cx="141" cy="142" r="132" stroke="#bee4cd" stroke-opacity=".23" stroke-dasharray="2 8"/>
  <path d="M62 48v22M51 59h22M215 210v20m-10-10h20" stroke="#eac383" stroke-width="2" stroke-linecap="round"/>
  <path d="M201 31q1 12 13 13-12 1-13 13-1-12-13-13 12-1 13-13ZM27 178q1 9 10 10-9 1-10 10-1-9-10-10 9-1 10-10Z" fill="#bfe6c7"/>
  <g transform="rotate(-10 141 144)" stroke-linejoin="round">
    <path d="M39 93Q91 87 141 109Q183 87 243 93V207Q195 200 141 218Q97 199 39 207Z" fill="#0e3034"/>
    <path d="M39 89Q91 83 141 105Q183 83 243 89V201Q195 194 141 212Q97 193 39 201Z" fill="#359084" stroke="#5db29b" stroke-width="2"/>
    <path d="M48 86Q96 75 141 101Q185 75 234 86V193Q183 184 141 205Q94 184 48 193Z" fill="#d8d8bf" stroke="#e7e5cd" stroke-width="3"/>
    <path d="M52 79Q97 69 141 95V198Q95 177 52 186Z" fill="#f0eed7"/>
    <path d="M230 79Q180 69 141 95V198Q184 177 230 186Z" fill="#fffaf0"/>
    <path d="M65 100Q93 95 125 111M65 114Q93 109 125 125M65 128Q93 123 125 139M65 142Q93 137 125 153M65 156Q86 152 103 159M161 109Q189 94 219 99M161 123Q189 108 219 113M161 137Q189 122 219 127M161 151Q189 136 219 141" stroke="#a3b7a5" stroke-width="3" stroke-linecap="round"/>
    <path d="M66 114Q84 111 97 115" stroke="#ebbe77" stroke-width="7" stroke-linecap="round"/>
    <path d="M118 191V225L125 219L132 228V196Z" fill="#e59e65"/>
    <g transform="rotate(33 199 131)">
      <path d="M192 57h14v111l-7 21-7-21Z" fill="#ebbf72"/>
      <path d="M199 57h7v111h-7Z" fill="#b97943"/>
      <path d="M192 70h14M192 165h14" stroke="#ffefc0" stroke-width="4"/>
      <path d="M196 181h6l-3 8Z" fill="#29464c"/>
      <path d="M192 57v-7a7 7 0 0 1 14 0v7Z" fill="#ecdfbf"/>
    </g>
  </g>
</svg>`;
