// Google Sheets Integration for Club del Espectador
const SHEET_ID = '1RXkacnd3Ig5xm_Vws5bGNWKh4-czpEYrpGq6AJLMIkQ';
const SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv`;

// Fetch and parse CSV from Google Sheets
async function loadAgendaFromSheets() {
  try {
    const response = await fetch(SHEET_URL);
    if (!response.ok) throw new Error(`La planilla respondió ${response.status}`);
    const csvText = await response.text();
    const events = parseCSV(csvText);

    // Group events by month
    const eventsByMonth = groupEventsByMonth(events);

    // Render agenda
    renderAgenda(eventsByMonth);
    ocultarCargando();

    console.log('✅ Agenda cargada correctamente desde Google Sheets');
  } catch (error) {
    console.error('❌ Error cargando agenda:', error);
    showFallbackAgenda();
  }
}

// Parse CSV data
function parseCSV(csvText) {
  const lines = csvText.trim().split('\n');
  const headers = parseCSVLine(lines[0]);
  const events = [];

  // Find column indices
  const indices = {
    fecha: headers.findIndex(h => h.toLowerCase().includes('fecha')),
    hora: headers.findIndex(h => h.toLowerCase().includes('hora')),
    evento: headers.findIndex(h => h.toLowerCase().includes('evento')),
    lugar: headers.findIndex(h => h.toLowerCase().includes('lugar')),
    descripcion: headers.findIndex(h => h.toLowerCase().includes('descripcion') || h.toLowerCase().includes('desc'))
  };

  // Si no es la planilla (por ejemplo, la página de login de Google), avisar
  if (indices.fecha < 0) throw new Error('La planilla no tiene la columna Fecha');

  // Parse rows
  for (let i = 1; i < lines.length; i++) {
    const line = parseCSVLine(lines[i]);
    if (line.length > 0 && line[0].trim()) { // Skip empty rows
      events.push({
        fecha: line[indices.fecha]?.trim() || '',
        hora: line[indices.hora]?.trim() || '',
        evento: line[indices.evento]?.trim() || '',
        lugar: line[indices.lugar]?.trim() || '',
        descripcion: line[indices.descripcion]?.trim() || ''
      });
    }
  }

  return events;
}

// Parse CSV line (handle quoted values)
function parseCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    const nextChar = line[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current);

  return result;
}

// Lee la fecha de la planilla sin pasar por UTC: new Date('2026-04-20') es la
// medianoche de Londres, o sea el 19 a la noche en Argentina.
// Acepta 2026-04-20, 20/04/2026, 20-4-26, 04-20-2026, "20 de abril de 2026" y
// "April 20, 2026". Si puede ser día/mes o mes/día, va día/mes.
const MESES_CORTOS = {
  ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7,
  ago: 8, aug: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12, dec: 12
};
const MESES_LETRAS = /^(ene(ro)?|jan(uary)?|feb(rero|ruary)?|mar(zo|ch)?|abr(il)?|apr(il)?|mayo?|jun(io|e)?|jul(io|y)?|ago(sto)?|aug(ust)?|sep(t|tiembre|tember)?|set(iembre)?|oct(ubre|ober)?|nov(iembre|ember)?|dic(iembre)?|dec(ember)?)$/;

function parseFecha(texto) {
  const t = String(texto).trim().toLowerCase();
  let anio, mes, dia, m;

  if ((m = t.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})(?!\d)/))) {
    [anio, mes, dia] = [+m[1], +m[2], +m[3]];
  } else if ((m = t.match(/(?:^|\s)(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4}|\d{2})(?!\d)/))) {
    [dia, mes, anio] = [+m[1], +m[2], +m[3]];
    if (mes > 12) [dia, mes] = [mes, dia];
    if (anio < 100) anio += 2000;
  } else {
    // Con el mes en letras, en castellano o en inglés
    const palabra = (t.match(/[a-z]+/g) || []).find(p => MESES_LETRAS.test(p));
    const numDia = t.match(/(?:^|\D)(\d{1,2})(?!\d)/);
    const numAnio = t.match(/\d{4}/);
    if (!palabra || !numDia || !numAnio) return null;
    [dia, mes, anio] = [+numDia[1], MESES_CORTOS[palabra.slice(0, 3)], +numAnio[0]];
  }

  const fecha = new Date(anio, mes - 1, dia);
  // new Date corre las fechas que no existen (31/02 pasa a marzo): esas no valen
  const existe = fecha.getFullYear() === anio && fecha.getMonth() === mes - 1 && fecha.getDate() === dia;
  return existe ? fecha : null;
}

// '9:30' -> '09:30', para que se ordene antes que '19:00'
function horaParaOrdenar(hora) {
  return (hora || '00:00').padStart(5, '0');
}

// Group events by month: { '2026-04': [eventos en orden] }
function groupEventsByMonth(events) {
  const months = {};

  events.forEach(event => {
    if (!event.fecha) return;

    const date = parseFecha(event.fecha);
    if (!date) {
      console.warn('Fecha que no se entiende en la agenda:', event.fecha);
      return;
    }

    const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    if (!months[monthKey]) {
      months[monthKey] = [];
    }
    months[monthKey].push({ ...event, date });
  });

  // Sort by day, then by time
  Object.values(months).forEach(lista => lista.sort((a, b) =>
    a.date - b.date || horaParaOrdenar(a.hora).localeCompare(horaParaOrdenar(b.hora))
  ));

  return months;
}

// '2026-04' -> 'Abril de 2026'
function nombreDelMes(monthKey) {
  const [anio, mes] = monthKey.split('-').map(Number);
  const nombre = new Date(anio, mes - 1, 1).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
  return nombre.charAt(0).toUpperCase() + nombre.slice(1);
}

// Render agenda in the page
function renderAgenda(eventsByMonth) {
  const agendaContainer = document.querySelector('.agenda-container');
  if (!agendaContainer) return;

  // Clear existing content
  agendaContainer.innerHTML = '';

  // Get month keys sorted
  const monthKeys = Object.keys(eventsByMonth).sort();

  if (monthKeys.length === 0) {
    agendaContainer.innerHTML = '<p class="text-center" style="padding: 2rem;">No hay eventos programados</p>';
    return;
  }

  // Create tabs
  const tabsContainer = document.createElement('div');
  tabsContainer.className = 'agenda-tabs';
  tabsContainer.style.display = 'flex';
  tabsContainer.style.gap = '1rem';
  tabsContainer.style.marginTop = '3%';
  tabsContainer.style.marginBottom = '1.5rem';
  tabsContainer.style.flexWrap = 'wrap';

  monthKeys.forEach((month, index) => {
    const btn = document.createElement('button');
    btn.className = `agenda-tab ${index === 0 ? 'active' : ''}`;
    btn.textContent = nombreDelMes(month);
    btn.onclick = () => mostrarMesAgenda(month);
    tabsContainer.appendChild(btn);
  });

  agendaContainer.appendChild(tabsContainer);

  // Create content sections
  monthKeys.forEach((month, index) => {
    const section = document.createElement('div');
    section.id = `agenda-${month}`;
    section.className = 'timeline tab-content';
    section.style.display = index === 0 ? 'block' : 'none';

    eventsByMonth[month].forEach(event => {
      const eventDiv = document.createElement('div');
      eventDiv.className = 'event';

      const dateTimeDiv = document.createElement('div');
      dateTimeDiv.className = 'date-time';

      const dateP = document.createElement('p');
      dateP.textContent = formatDate(event.date);
      dateTimeDiv.appendChild(dateP);

      if (event.hora) {
        const timeP = document.createElement('p');
        timeP.textContent = event.hora + ' HS';
        dateTimeDiv.appendChild(timeP);
      }

      const detailsDiv = document.createElement('div');
      detailsDiv.className = 'details';

      const titleH3 = document.createElement('h3');
      titleH3.textContent = event.evento;
      detailsDiv.appendChild(titleH3);

      if (event.lugar) {
        const lugarP = document.createElement('p');
        lugarP.textContent = event.lugar;
        detailsDiv.appendChild(lugarP);
      }

      if (event.descripcion) {
        const descP = document.createElement('p');
        descP.textContent = event.descripcion;
        descP.style.fontSize = '0.9em';
        descP.style.marginTop = '0.5rem';
        descP.style.opacity = '0.8';
        detailsDiv.appendChild(descP);
      }

      eventDiv.appendChild(dateTimeDiv);
      eventDiv.appendChild(detailsDiv);
      section.appendChild(eventDiv);
    });

    agendaContainer.appendChild(section);
  });
}

// Format date to Spanish format
function formatDate(date) {
  return date.toLocaleDateString('es-AR', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
}

// Show/hide months
function mostrarMesAgenda(month) {
  // Hide all
  document.querySelectorAll('.agenda-container .tab-content').forEach(el => {
    el.style.display = 'none';
  });

  // Remove active class from tabs
  document.querySelectorAll('.agenda-tab').forEach(btn => {
    btn.classList.remove('active');
  });

  // Show selected
  const selected = document.getElementById(`agenda-${month}`);
  if (selected) {
    selected.style.display = 'block';
  }

  // Add active class to clicked button
  event.target?.classList.add('active');
}

// Fallback: si la planilla no carga, avisar en la página
function showFallbackAgenda() {
  ocultarCargando();
  const agendaContainer = document.querySelector('.agenda-container');
  if (!agendaContainer) return;
  agendaContainer.innerHTML = '<p class="text-center" style="padding: 2rem;">No pudimos cargar la agenda. Probá de nuevo en un rato.</p>';
}

// Saca el "Cargando eventos..." de abajo del título
function ocultarCargando() {
  document.querySelector('#agenda .section-title p')?.remove();
}

// Load on page ready
document.addEventListener('DOMContentLoaded', loadAgendaFromSheets);
