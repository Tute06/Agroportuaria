(() => {
  const content = document.querySelector('#scenario-content');
  const action = document.querySelector('#simulate-action');
  let scenario = 'silos';
  let applied = false;
  function render() {
    if (scenario === 'silos') {
      content.innerHTML = `<div class="forecast-main"><b>800</b><span>camiones previstos</span></div><div class="mix-bar"><span style="width:65%"></span><span style="width:35%"></span></div><div class="mix-labels"><span>520 con trigo</span><span>280 con soja</span></div><div class="capacity-row"><span>Silo de soja asignado</span><b>92% ocupado</b></div><div class="meter"><i style="width:92%"></i></div><div class="capacity-row"><span>Silo 4</span><b>${applied ? 'Reasignación a validar' : 'Vacío'}</b></div><div class="meter free"><i style="width:${applied ? 30 : 0}%"></i></div><div class="alert ${applied ? 'success' : ''}">${applied ? '<b>Plan alternativo simulado.</b> Reprogramá los 200 camiones de soja en riesgo. Evaluá usar el silo 4, sujeto a compatibilidad del grano y capacidad operativa.' : '<b>200 camiones de soja en riesgo de espera.</b> Su silo de destino está al 92%. Detectá el conflicto antes de que lleguen; el silo 4 está vacío.'}</div>`;
    } else {
      content.innerHTML = `<div class="forecast-main"><b>1.200</b><span>arribos en una franja de 6 h</span></div><div class="mix-bar"><span style="width:75%"></span><span style="width:25%;background:#dfa24b"></span></div><div class="mix-labels"><span>900 pueden pasar por balanza</span><span>300 exceden la capacidad</span></div><div class="capacity-row"><span>Capacidad de balanza en 6 h</span><b>900 camiones</b></div><div class="capacity-row"><span>${applied ? 'Reprogramación propuesta' : 'Exceso de llegadas'}</span><b>300 camiones</b></div><div class="alert ${applied ? 'success' : ''}">${applied ? '<b>Redistribución simulada.</b> Mové 300 turnos a otras franjas con capacidad disponible, a confirmar con la terminal y los conductores. La demanda de esta franja queda en 900.' : '<b>300 camiones podrían quedar esperando en playa.</b> El volumen previsto supera la capacidad de balanza de esta franja. Tenés margen para reorganizar los turnos.'}</div>`;
    }
    action.textContent = applied ? 'Volver al escenario inicial' : 'Simular reprogramación';
  }
  document.querySelectorAll('[data-scenario]').forEach(button => {
    button.addEventListener('click', () => {
      scenario = button.dataset.scenario; applied = false;
      document.querySelectorAll('[data-scenario]').forEach(item => {item.classList.toggle('active', item === button); item.setAttribute('aria-pressed', String(item === button));});
      render();
    });
  });
  action.addEventListener('click', () => {applied = !applied; render();});
  render();
})();
