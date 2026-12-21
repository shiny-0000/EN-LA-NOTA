# EN LA NOTA. — frontend + backend

Servidor Node (Express) con base de datos SQLite. Sirve la página y una API en `/api`.

## Correrlo en tu compu
Requiere Node 22.13 o más nuevo (usa el SQLite integrado: no hay que compilar nada).
```
npm install
ADMIN_PASSWORD="una-clave-larga" npm start
```
Abrí http://localhost:3000. En Windows (PowerShell): `$env:ADMIN_PASSWORD="una-clave-larga"; npm start`.

## Entrar como administrador
Usuario `admin` (o el que pongas en `ADMIN_USER`) y la clave de `ADMIN_PASSWORD`.
Si no definís la variable, usa la clave demo `admin nota`: **no la dejes así al publicar**.

## Variables de entorno
- `ADMIN_PASSWORD`: clave del administrador (se aplica en cada arranque).
- `ADMIN_USER`: nombre del administrador (por defecto `admin`).
- `PORT`: puerto (por defecto 3000; los hostings lo definen solos).
- `DATA_DIR`: carpeta donde se guardan la base de datos y los archivos subidos (por defecto `./data`).
- `JWT_SECRET`: opcional; si no la definís se genera y se guarda en `DATA_DIR/.secret`.

## Publicarlo (Render, Railway, Fly.io, un VPS…)
1. Subí esta carpeta a un repositorio (sin `node_modules` ni `data`, ya están en `.gitignore`).
2. Comando de instalación `npm install` y de arranque `npm start`.
3. Definí `ADMIN_PASSWORD`.
4. **Importante:** montá un disco persistente y apuntá `DATA_DIR` a él (por ejemplo `/var/data`). Sin disco persistente, la base y los audios se borran en cada deploy.
5. Usá HTTPS (los hostings lo dan por defecto): la cookie de sesión se marca segura automáticamente.

## Backup
Copiá la carpeta `DATA_DIR` completa (`nota.db` + `uploads/`).

## Qué hace
Registro e inicio de sesión (contraseñas con bcrypt, sesión en cookie httpOnly), un voto por persona, propuestas de temas, foto de perfil, y panel admin para álbumes, canciones (con audio), artistas y propuestas. Los archivos subidos se validan por tipo y tamaño.

## Revistas y shows
- **Tapas:** la primera vez que arranca se crean 3 revistas en blanco. En el panel admin, pestaña **Revistas**, elegí una y editala: agregá textos (tamaño, color, tipografía, giro y dirección vertical) e imágenes, arrastralos con el mouse, sumá páginas y guardá. El público elige cuál revista ver y pasa las páginas.
- **Shows:** pestaña **Shows** del panel: artista principal, telonero, fecha, lugar, duración, info, tracklist (un tema por línea), flyer y link de entradas.

## Estructura
- `server.js`: API y base de datos.
- `public/index.html`: la página.
- `public/api.js`: conecta la página con la API.
- `public/extra.js` y `public/extra.css`: revistas (visor y editor) y shows.
