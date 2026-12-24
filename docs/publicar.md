# Publicar una versión

La app de escritorio busca versiones nuevas en las *releases* de este repo. Para que las vea, cada release tiene que llevar el instalador y su `latest.yml`.

## Pasos

En `main`, al día y con las pruebas en verde. El ejemplo usa la 0.7.0:

1. Sube el número. Tiene que ser mayor que el último publicado; si es igual, la app no avisa.

   ```powershell
   npm version 0.7.0 --no-git-tag-version
   ```

   Guarda `package.json` y `package-lock.json` en un commit (`chore: versión 0.7.0`) y súbelo a `main`.

2. Construye el instalador. Este comando nunca publica nada.

   ```powershell
   npm run dist:win
   ```

3. Crea la release con los tres archivos que quedan en `release\`. Usa tu sesión de `gh`; ni el comando ni la app llevan llaves.

   ```powershell
   gh release create v0.7.0 --target main --title "v0.7.0" --generate-notes release/Colmena-Setup-0.7.0.exe release/Colmena-Setup-0.7.0.exe.blockmap release/latest.yml
   ```

4. Comprueba que estén los tres.

   ```powershell
   gh release view v0.7.0 --json assets --jq ".assets[].name"
   ```

5. Si también va a npm: `npm publish`, como siempre.

## Qué tener en cuenta

- **No cambies los nombres de los archivos** ni edites `latest.yml`: trae el nombre y la huella (SHA-512) del instalador, y si no coinciden la app descarta la descarga.
- **Toda release debe llevar los tres archivos**, aunque el cambio sea solo de npm. La app mira únicamente la última: si esa no los trae, no avisa nada hasta la siguiente que sí.
- Los borradores y las marcadas como *pre-release* no le llegan a nadie. Sirve para revisarla antes de soltarla.
- La primera versión con este aviso hay que instalarla a mano: las anteriores no saben buscar.

## El instalador no está firmado

- **La actualización funciona sin firma en Windows.** electron-updater 6 solo revisa la firma si la app se construyó con un certificado; sin él, comprueba la huella y sigue.
- Esa huella detecta una descarga dañada, no a un impostor: viaja en la misma release. **Quien pueda publicar releases en este repo puede instalar código en los equipos que usan la app**, así que la cuenta de GitHub necesita verificación en dos pasos.
- En la primera instalación, Windows muestra «Windows protegió su PC». Sin firma, la reputación empieza de cero en cada versión ([Microsoft](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation)).
- Con el Control inteligente de aplicaciones de Windows 11 activo, Windows puede bloquear un instalador sin firma aunque lo haya descargado la propia app. Si pasa, Colmena se cierra y al abrirla sigue la versión anterior.
- **Al pasar a electron-builder 27 y electron-updater 7** esto cambia: rechazan las actualizaciones sin firma. Habría que firmar o poner `verifyUpdateCodeSignature: false` en `win`, en `electron-builder.yml`.
