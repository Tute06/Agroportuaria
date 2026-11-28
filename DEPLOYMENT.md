# Publicar la landing en GitHub Pages

La landing es estática, sin instalación ni compilación. El archivo de entrada es `index.html` en la raíz. Las fuentes y sus licencias se incluyen en `fonts/`.

El owner del repositorio puede publicarla desde:

1. **Settings → Pages**.
2. En **Build and deployment**, seleccionar **Deploy from a branch**.
3. Elegir la rama **main** y la carpeta **/ (root)**.
4. Guardar y esperar a que finalice el despliegue de Pages.

URL esperada después de habilitar Pages: https://tute06.github.io/Agroportuaria/

Los ejemplos son conceptuales y no se conectan a un modelo entrenado ni a datos reales. La Demo Interactiva está en `mockup/index.html` y la landing lo enlaza desde su sección de demo. Ambos se publican con la misma configuración de Pages. La Demo Interactiva no requiere un backend: la simulación corre en el navegador y los fondos cartográficos se solicitan a proveedores externos, con una alternativa vectorial local.
