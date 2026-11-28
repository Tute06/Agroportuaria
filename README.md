# Agroportuaria

**Inteligencia operativa para anticipar la carga que llega a puertos y terminales agroportuarias.**

Agroportuaria conecta la información del viaje con la capacidad de recepción de la terminal. La propuesta combina datos procesados, tráfico, geolocalización y machine learning para responder tres preguntas: **qué grano viene, cuándo llega y dónde puede recibirse**.

[Conocé la propuesta](https://tute06.github.io/Agroportuaria/) · [Abrí la Demo Interactiva](https://tute06.github.io/Agroportuaria/demo/index.html) · [Documentación](https://docs.google.com/presentation/d/1hxXzQSkG_HVDueIrTNo2ASBMGADZQAqA/edit?usp=sharing&ouid=109249245337737931991&rtpof=true&sd=true)

## El problema

Un turno asignado no garantiza una hora real de llegada. El tráfico, los controles y los imprevistos del conductor pueden concentrar los arribos en una misma franja. A su vez, tener capacidad general en el puerto no significa tener espacio en el silo destinado a un grano específico.

Cuando esa información llega tarde, la terminal debe resolver la saturación con los camiones esperando afuera o en playa. El desafío es conectar la carga que viene en camino con lo que ocurre dentro del puerto: balanzas, ciclo de recepción y disponibilidad silo por silo.

**Nuestro cliente es el puerto o la terminal agroportuaria.** Le ofrecemos información procesada y predicciones para planificar su operación; al conductor, herramientas para simplificar el registro y acompañar su viaje.

## Cómo funciona

1. **Identificar el viaje.** El conductor escanea el QR de la Carta de Porte Electrónica (CPE) o ingresa el Código de Trazabilidad de Granos (CTG). El registro se complementa con la documentación y los datos aportados por la terminal y el puerto.
2. **Dar visibilidad de la carga en camino.** El puerto recibe actualizaciones en tiempo real sobre la carga por recibir y los estados del recorrido.
3. **Actualizar el arribo estimado.** Un algoritmo incorpora tráfico, geolocalización, estados de puntos de control y última milla. La estimación se actualiza con el viaje, en lugar de depender únicamente de kilómetros o bandas horarias.
4. **Cruzar demanda y capacidad.** La información de los arribos se combina con la capacidad de balanza, el ciclo de recepción y la ocupación de cada silo para detectar conflictos antes de que lleguen los camiones.
5. **Reorganizar los turnos.** Ante una sobrecarga prevista o un imprevisto del conductor, la terminal puede evaluar reprogramaciones según su capacidad disponible.

## Qué decisiones queremos anticipar

### Capacidad de recepción por grano y por silo

> Mañana se prevén 800 camiones: 520 con trigo y 280 con soja. De los de soja, 200 tienen asignado un silo que está al 92% de ocupación. El silo 4 está vacío.

El total de camiones no cuenta toda la historia. Agroportuaria busca advertir qué cargas pueden quedar esperando y permitir que la terminal evalúe reprogramar turnos o reasignar un silo, según la compatibilidad del grano y la capacidad operativa.

### Demanda sobre balanza y espera en playa

> En una franja de 6 horas se prevén 1.200 arribos, pero la capacidad de balanza es de 900 camiones. Hay un excedente de 300 camiones que podría quedar esperando en playa.

Anticipar ese desbalance permite proponer una distribución de turnos en otras franjas con capacidad disponible, coordinada con la terminal y los conductores.

*Ambos ejemplos usan cifras ilustrativas para explicar la propuesta; no representan resultados medidos.*

## El rol del machine learning

La propuesta es utilizar datos operativos e históricos para estimar:

- **El ciclo real de recepción:** cuánto tarda el camión en completar las etapas de la operación.
- **La cola de balanza:** cómo los arribos previstos y el ritmo de atención pueden generar espera.
- **La capacidad silo por silo:** cómo la carga entrante y el estado de cada silo condicionan la recepción por grano.

Estas estimaciones, junto con el arribo actualizado por tráfico y geolocalización, buscan ayudar al equipo de operaciones a decidir con anticipación. Las reprogramaciones y reasignaciones quedan sujetas a la validación de la terminal.

## Qué aporta al conductor

El conductor participa con un registro inicial mediante CPE o CTG, visibilidad de los estados del viaje y la posibilidad de comunicar imprevistos para evaluar un nuevo turno. El objetivo es facilitar la coordinación del recorrido y reducir las esperas evitables.

## Estado del proyecto

Este repositorio contiene la **landing y demostraciones conceptuales para el hackathon**: los escenarios de capacidad de silos y espera en playa, y una **Demo Interactiva** separada en `demo/`, con mapa, simulación de camiones, balance de granos y abastecimiento de buques. La landing enlaza a la Demo Interactiva y ambos funcionan como sitios estáticos.

El prototipo explica la experiencia y las decisiones que buscamos habilitar. **Todavía no está conectado a datos operativos reales, a sistemas de CPE/CTG ni a un modelo de machine learning entrenado.** El seguimiento en tiempo real y las predicciones descriptas forman parte de la solución propuesta.

El siguiente paso es validar el flujo con una terminal e integrar datos de viajes, puntos de control, balanzas y silos para desarrollar y evaluar las estimaciones.
