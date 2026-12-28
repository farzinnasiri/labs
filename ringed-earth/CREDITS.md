# Ringed Earth credits

The panoramic photographs are [CC0 from Poly Haven](https://polyhaven.com/license). They were cropped, masked and processed into local textures for real-time lighting.

- [Venice Sunrise](https://polyhaven.com/a/venice_sunrise) by Greg Zaal
- [Seal Point Lighthouse](https://polyhaven.com/a/seal_point_lighthouse) by Jenelle van Heerden
- [Small Harbour Sunset](https://polyhaven.com/a/small_harbour_sunset) by Greg Zaal, processed by Jarod Guest
- [Highway Bridge Sunset](https://polyhaven.com/a/highway_bridge_sunset) by Jenelle van Heerden, processed by Dario Barresi
- [Scythian Tombs Pure Sky](https://polyhaven.com/a/scythian_tombs_puresky) by Sergej Majboroda, with sky edits by Jarod Guest
- [Kloofendal 48d Partly Cloudy Pure Sky](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) by Greg Zaal, with sky edits by Jarod Guest

The star texture is a luminance conversion of [Deep Star Maps 2020](https://science.nasa.gov/svs/deep-star-maps-2020/) by Ernie Wright, NASA/Goddard Space Flight Center Scientific Visualization Studio. See the [SVS public-domain guidance](https://science.nasa.gov/svs/svs-faq/).

Inter and Newsreader are distributed via Fontsource under the SIL Open Font License 1.1. The [Inter licence](public/licenses/inter.txt) and [Newsreader licence](public/licenses/newsreader.txt) ship with the static files.

Major ring boundaries follow the [PDS Ring-Moon Systems Node tables](https://pds-rings.seti.org/saturn/saturn_rings_table.html). Divide Saturn-centred distances by 60,268 km and multiply by a spherical Earth radius of 6,371 km.

## Ring measurements and photographs

- NASA Planetary Data System, Ring-Moon Systems Node. [Voyager 2 PPS Delta Scorpii stellar occultation](https://pds-rings.seti.org/voyager/pps/profiles.html), VG_2801, [5 km Saturn profile](https://pds-rings.seti.org/holdings/volumes/VG_28xx/VG_2801/EASYDATA/KM005/PS1P01.TAB) and [label](https://pds-rings.seti.org/holdings/volumes/VG_28xx/VG_2801/EASYDATA/KM005/PS1P01.LBL). Column four gives normal opacity in the ultraviolet. I use it as an approximation for visible light. The conversion clamps negative noise to zero and saturated values to five, then averages pairs of samples.
- NASA/JPL/Space Science Institute. [A Full Sweep of Saturn’s Rings, PIA11142](https://science.nasa.gov/photojournal/a-full-sweep-of-saturns-rings/), Cassini, 26 November 2008. The comparison shows a rotated crop of the natural-colour mosaic. The renderer uses a central red-channel scan for relative brightness variation, registered approximately at major boundaries. The RGB tint, exposure, scattering and shadow rim are artistic choices. See the [JPL image use policy](https://www.jpl.nasa.gov/jpl-image-use-policy/).

The two derived profiles ship in src/radial.js. To regenerate them, run `node scripts/prepare-rings.mjs PS1P01.TAB PIA11142.jpg` with the original 12,126-pixel JPEG. The F ring is modelled separately and the Encke and Keeler gaps are cleared of measurement noise.
