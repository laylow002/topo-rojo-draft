# Topo Rojo Draft

Ayudante de draft para Ranked de Brawl Stars. Eliges mapa, marcas baneos y picks en el orden 1-2-2-1, y te dice qué
brawler conviene en cada momento y por qué.

Hecho con Angular. Es gratis de alojar: la web va en Vercel y la recogida de datos en GitHub Actions.

## Cómo se usa

| Acción | Ordenador | Móvil |
| --- | --- | --- |
| Elegir | Clic izquierdo, o escribir el nombre y pulsar Intro | Tocar, en la pestaña Picks |
| Banear | Clic derecho, o Mayús+Intro | Tocar en la pestaña Baneos, o mantener pulsado |
| Deshacer | Ctrl+Z | Botón Deshacer |
| Ver counters y compañeros | Dejar el ratón quieto sobre un brawler | Botón Counters |

Mientras elige un equipo se ve también lo que querrá el otro, para quitárselo o banearlo antes.

Con los seis picks puestos sale el repaso: la nota de tu draft, cada pick comparado con lo mejor que había en su turno,
quién gana cada cruce, qué cambios mejorarían tu equipo y dónde apuntar el resultado. El historial y los brawlers
marcados como propios se guardan solo en el navegador. «Compartir» copia un enlace con el draft entero.

**Entrenar** plantea un draft contra la máquina en un mapa al azar: tres baneos cada uno y ninguna nota a la vista hasta
el final (con «Pistas» se ven). La media de los últimos diez se guarda en el navegador.

**Guía** enseña los mejores picks y baneos de cada mapa, los mapas de cada brawler y, si marcas los tuyos, a quién te
conviene subir: el que más sube la nota esperada de tu mejor pick libre, contando con que a los buenos los banean.

**Jugador** enseña las últimas partidas de Ranked de cualquier tag: una definición de cada ronda («Intocable», «Solo ante
el peligro»), las estadísticas de los seis, qué ventaja daba el draft y cómo le va con cada brawler y mapa. La API oficial
solo da las últimas 25 rondas de todos los modos, así que las de Ranked que se ven se van guardando en el navegador, hasta
240 por jugador. La dirección (`#j=TAG`) se puede compartir. Necesita la clave en Vercel, el paso 4 de abajo.

## Activar los datos reales

Sin clave de la API, la app usa un **modelo base**: roles de cada brawler, terreno del mapa y modo de juego. Son
estimaciones a mano, no porcentajes de victoria. Para usar partidas reales:

1. Entra en [developer.brawlstars.com](https://developer.brawlstars.com), crea una clave y pon como IP permitida
   `45.79.218.79`, la del proxy de RoyaleAPI. Hace falta porque GitHub y Vercel no tienen IP fija.
2. En GitHub: **Settings → Secrets and variables → Actions → New repository secret**, con el nombre `BRAWL_API_TOKEN`.
3. En **Actions → Actualizar datos → Run workflow**, lanza la primera recogida. Después se repite cada 6 horas.
4. Opcional: añade la misma variable `BRAWL_API_TOKEN` en Vercel (**Settings → Environment Variables**) y vuelve a
   desplegar. Activa la sección Jugador y limitar las recomendaciones a tus brawlers de nivel 11.

La clave nunca llega al navegador. GitHub pausa las tareas programadas de los repositorios públicos tras 60 días sin
actividad; si pasa, se reactivan desde la pestaña Actions.

## De dónde salen los datos

| Fuente | Para qué | Clave |
| --- | --- | --- |
| [API oficial de Brawl Stars](https://developer.brawlstars.com) | Partidas de Ranked, clasificaciones y perfiles | Sí |
| [Brawl Stars Ranked Matches](https://huggingface.co/datasets/EliF77/brawlstars-ranked), de Eli Fried (MIT) | Unos 2 millones de partidas de Legendario I o más por temporada: victorias por mapa, parejas y counters | No |
| [Proxy de RoyaleAPI](https://docs.royaleapi.com/proxy.html) | Llamar a la API oficial sin IP fija | No |
| [BrawlAPI](https://brawlapi.com) | Lista de brawlers y mapas | No |
| [brawlstats.org](https://brawlstats.org/en/wf) | Picks y baneos de los 91 sets del Mundial 2026 y uso en los entrenamientos de los equipos profesionales. Es una copia fija, en `public/data/pro.json` | No |
| CDN de [Brawlify](https://brawlify.com) | Retratos y planos, guardados en WebP en `public/img` | No |

## Cómo se calcula la nota

Cada brawler parte de su fuerza en el mapa. Se suma lo que gana o pierde contra cada rival y junto a cada aliado, y se
resta el riesgo de que el rival, si aún le quedan picks, saque un counter. 50 es un pick neutro.

Los pesos están elegidos para acertar en 60.000 enfrentamientos que el cálculo no había visto: cuando dice 55 %, ese equipo
gana cerca del 55 % de las partidas. En parejas y counters se descuenta lo fuerte que es cada brawler en el mapa, para que
dos brawlers buenos en Atraco no parezcan una pareja perfecta solo por eso.

Con pocas partidas manda el modelo base y con muchas mandan los datos. Las partidas pierden la mitad de su peso cada 7
días, para seguir los cambios de meta. Solo cuentan partidas de Ranked en las que los seis jugadores son Legendario I o más
(`MIN_RANK`), y en cada recogida un jugador cuenta como mucho 4 partidas con el mismo brawler (`TOPE_JUGADOR`): así unos
pocos especialistas no inflan a su favorito. Al bajar el rango se conserva lo recogido; con cualquier otro
cambio de los dos, la recogida empieza de cero.

Un brawler que casi nadie elige ni banea en un mapa no se recomienda ahí, aunque gane mucho en otros modos o haga counter a un rival. Los baneos
recomendados combinan su fuerza en el mapa con cuántas veces lo banean de verdad (`bannedBrawler` en la API oficial, un
baneo por jugador y contado una vez por enfrentamiento).

Lo que eligen y banean los profesionales suma un poco, sobre todo en los mapas que se jugaron en el Mundial. Nunca resta,
porque hay brawlers que salieron después.

Bea no se recomienda ni cuenta en los datos: sus números en Ranked salen inflados por tramposos. Se puede marcar igual si
la elige el rival. La lista está en `EXCLUIDOS`, en `motor.ts`.

- `src/app/core/motor.ts`: el cálculo.
- `src/app/core/rasgos.ts`: el modelo base. Aquí se ajusta un brawler o un mapa.
- `src/app/core/repaso.ts`: nota de cada pick. Resta 1,6 puntos por cada punto de nota que le saca el mejor disponible.
- `src/app/core/maquina.ts`: el rival de los entrenamientos, que sortea entre los seis mejores.
- `src/app/core/guia.ts`: mejores picks por mapa, mapas de cada brawler y a quién conviene subir.
- `src/app/core/cronica.ts`: junta las rondas en partidas y elige la definición de cada una. Aquí se cambian o añaden.
- `src/app/ui/gestos.ts`: qué hace cada clic, toque o pulsación larga.
- `src/app/ui/movimiento.ts`: las animaciones, hechas con la API del navegador y sin librerías.
- `scripts/recolector.mjs`: la recogida de partidas de la API oficial, de donde salen los baneos.
- `api/` y `scripts/oficial.mjs`: las funciones de Vercel que leen un tag de la API oficial sin enseñar la clave.
- `scripts/abierto.mjs`: resume el conjunto abierto con DuckDB. Si Hugging Face falla, se usa la última copia.
- Las dos recogidas guardan recuentos, sin tags ni nombres de jugadores.

## Seguridad

- La clave de la API solo está en los secretos de GitHub (y de Vercel, si activas la búsqueda por tag). En el robot de
  datos la ve únicamente el paso que recoge partidas, y ese trabajo no puede escribir en el repositorio.
- Las acciones de GitHub van fijadas a un commit.
- `vercel.json` pone una política de contenido estricta: la web solo ejecuta su propio código y no se puede incrustar en
  otras. Por eso no se pueden usar estilos ni scripts dentro del HTML.
- `src/app/core/validar.ts` comprueba lo que llega de fuera (enlaces, datos y lo guardado en el navegador). Si algo está
  estropeado se descarta, sin dejar la web en blanco.

## Desarrollo

```bash
npm install
npm start          # http://localhost:4200
npm test
npm run catalogo   # refresca brawlers y mapas desde BrawlAPI
npm run imagenes   # descarga los retratos y planos que falten
```

Al cambiar la temporada, si aún no hay datos reales, actualiza la lista de mapas en `scripts/catalogo.mjs` y ejecuta
`npm run catalogo` y `npm run imagenes`.

---

Este contenido no es oficial y no está respaldado por Supercell. Más información en la
[política de contenido de fans](https://supercell.com/en/fan-content-policy/).
