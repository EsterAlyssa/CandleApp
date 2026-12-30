# CandleApp

## Decisioni
- **Marca degli oli (2026-12-30):** ogni essenza ha sia la marca sia il venditore, entrambi facoltativi. La marca (chi produce l'olio) sta in `tech_data.brand`; il venditore (es. Amazon o un negozio fisico) resta nella colonna `supplier`.
- **Accesso ai dati (2026-12-30):** le API con dati personali rispondono solo a chi ha fatto l'accesso, e ognuno vede e modifica solo i propri. Ogni nuova API usa `requireUser` di `candle_app/api/_auth.js` e filtra ogni query per quell'id, mai per un `user_id` mandato dal client. `families` e `pairings` restano pubbliche perché non contengono dati personali.
- **Durata dell'accesso (2026-12-30):** 90 giorni, rinnovati da soli usando l'app, così non serve rientrare spesso da telefono e computer.
- **Colori (2026-12-30):** il verde è il colore principale. La pagina iniziale e tutte le pagine senza accesso sono sempre verdi; l'azzurro compare solo nella sezione Umidificatore dopo l'accesso.
