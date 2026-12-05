# Memoria compartida entre sesiones

## Idea

Lo que una sesión de Claude aprende o decide en Colmena lo ven las demás. La idea viene de BrainHUD (LATINALU/BrainHUD), que reúne lo que aprenden distintos agentes y lo comparte por MCP. Colmena se queda con lo esencial y lo encaja en lo que ya tiene: cada sesión ya pasa por el servidor de Colmena.

## Qué se tomó y qué se dejó

- **Se tomó:** una herramienta `recordar` que guarda notas en el formato de memoria de Claude Code (`name`, `description`, `metadata.type`), firmadas con quien las escribió; una nota que ya existe recibe una sección fechada en vez de borrarse.
- **Se transformó:** las notas no las escribe cada agente por su cuenta, sino el servidor de Colmena. Así hay un solo escritor (sin carreras entre sesiones), cada nota sabe qué sesión y qué carpeta la escribió, y el panel la ve llegar en vivo.
- **Se dejó:** indexar el código de todos los proyectos (para eso ya están ccc y graphify), los hooks en cada pedido y en cada herramienta, la compilación automática y leer memorias de otros agentes. Colmena solo lee su propia carpeta de notas.

## Cómo funciona

1. Al lanzar una sesión de Claude, Colmena le pasa `--mcp-config` con un servidor MCP local y mínimo (`memory-mcp.cjs`, sin dependencias), igual que ya le pasa `--settings` con los hooks.
2. Ese MCP es un relevo: habla con el servidor de Colmena por HTTP con el mismo token y la misma cabecera de sesión que los hooks.
3. Al iniciar, el MCP entrega como instrucciones el índice de notas que le tocan a esa sesión: las de su carpeta y las de tipo `user` y `feedback`, que valen en todos lados. Es contexto automático sin un hook por pedido.
4. Herramientas:
   - `recordar(nombre, descripcion, tipo, contenido)`: crea la nota o le agrega una sección.
   - `buscar(consulta)`: busca en todas las notas, sin importar acentos ni mayúsculas, y devuelve las más parecidas completas.
5. Las notas viven en `%APPDATA%/colmena/memoria/*.md`. El panel tiene un botón «Memoria» con la lista en vivo (quién la escribió, desde qué carpeta y cuándo) y deja borrar las notas malas.

## Seguridad

- El endpoint `/memoria` exige el token de Colmena y una sesión conocida, como `/hook`, y acepta como mucho 64 KB.
- El nombre de la nota se convierte en slug (`a-z0-9-`), así que no se puede salir de la carpeta.
- Las notas de una sesión llegan a las instrucciones de las demás. Todas las sesiones son del mismo usuario, pero una nota mala se propaga: por eso cada una muestra quién la escribió y se puede borrar desde el panel.
