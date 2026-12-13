'use strict';

const header = document.getElementById('header');
const menu = document.getElementById('nav');
const toggle = document.getElementById('toggle');
const navigation = [...menu.querySelectorAll('a')];
const sections = navigation.map(link => document.querySelector(link.hash));

function showMenu(open) {
  menu.classList.toggle('open', open);
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? 'Tutup menu' : 'Buka menu');
}

toggle.addEventListener('click', () => showMenu(!menu.classList.contains('open')));
document.addEventListener('click', event => {
  if (!toggle.contains(event.target)) showMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.classList.contains('open')) {
    showMenu(false);
    toggle.focus();
  }
});
document.addEventListener('focusin', event => {
  if (!header.contains(event.target)) showMenu(false);
});

function markPosition() {
  header.classList.toggle('scrolled', window.scrollY > 4);
  const line = header.offsetHeight + 0.24 * window.innerHeight;
  let current = 0;
  sections.forEach((section, index) => {
    if (section.getBoundingClientRect().top <= line) current = index;
  });
  if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 3) {
    current = sections.length - 1;
  }
  navigation.forEach((link, index) => {
    if (index === current) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
}
let scheduled = false;
function onScroll() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => {
    markPosition();
    scheduled = false;
  });
}
window.addEventListener('scroll', onScroll, {passive:true});
window.addEventListener('resize', () => {
  if (window.innerWidth > 900) showMenu(false);
  onScroll();
});
markPosition();

// Fleet filters only affect the results, never the user's selected trip.
const filters = [...document.querySelectorAll('.filters button')];
const vehicles = [...document.querySelectorAll('.car')];
const count = document.getElementById('result-count');
filters.forEach(filter => {
  filter.addEventListener('click', () => {
    const category = filter.dataset.category;
    filters.forEach(btn => btn.setAttribute('aria-pressed', String(btn === filter)));
    let total = 0;
    vehicles.forEach(car => {
      car.hidden = category !== 'Semua' && car.dataset.category !== category;
      if (!car.hidden) total++;
    });
    count.textContent = total + ' mobil ditampilkan.';
    onScroll();
  });
});

// All dates refer to Purworejo, even for a customer booking from abroad.
const form = document.getElementById('trip');
const {unit, date, duration, service} = form.elements;
const dateLabel = document.getElementById('date-label');
const zone = 'Asia/Jakarta';
const displayDate = new Intl.DateTimeFormat('id-ID', {
  day:'numeric', month:'short', year:'numeric', timeZone:zone
});
const calendar = new Intl.DateTimeFormat('sv-SE', {
  day:'2-digit', month:'2-digit', year:'numeric', timeZone:zone
});
const buttons = document.querySelectorAll('a[data-car]');
const selects = [...form.querySelectorAll('select')];
const vehiclesById = new Map([...unit.options].map(opt => [opt.value, opt.textContent.trim()]));
selects.forEach(select => {
  const label = document.createElement('span');
  label.className = 'select-value';
  label.setAttribute('aria-hidden', 'true');
  select.before(label);
});
function refreshCalendar() {
  const today = calendar.format(new Date());
  date.min = today;
  if (date.value && date.value < today) date.value = '';
  document.getElementById('year').textContent = today.slice(0, 4);
}
function formattedDate() {
  return date.value ? displayDate.format(new Date(date.value + 'T12:00:00+07:00')) : '';
}
function whatsappUrl(id, direct = false) {
  const model = id ? vehiclesById.get(id) : 'mobil';
  const text = ['Halo AL Trans, saya ingin menyewa ' + model + ' di Purworejo.'];
  if (date.value) text.push('Tanggal sewa: ' + formattedDate());
  if (!direct || date.value || duration.selectedIndex !== 0) text.push((['Sekali jalan', 'Pulang pergi'].includes(duration.value) ? 'Rute: ' : 'Durasi: ') + duration.value);
  if (!direct || date.value || duration.selectedIndex !== 0 || service.selectedIndex !== 0 || unit.value === id) text.push('Layanan: ' + service.value);
  text.push('', 'Boleh minta info ketersediaan dan total biayanya? Terima kasih.');
  return form.action + '?text=' + encodeURIComponent(text.join('\n'));
}
function updateOptions() {
  selects.forEach(select => {
    const label = select.previousElementSibling;
    const choice = select.selectedOptions[0];
    const value = choice.textContent.trim();
    label.textContent = select === unit && unit.value ? value.replace(/^\S+\s+/, '') : value;
    if (select === duration && value === 'Lebih dari 14 hari') label.textContent = '15+ hari';
    if (choice.dataset.label) label.textContent = choice.dataset.label;
    label.classList.toggle('long', label.textContent.length > 11);
    select.title = value;
  });
  dateLabel.textContent = formattedDate() || 'Pilih tanggal';
  buttons.forEach(link => { link.href = whatsappUrl(link.dataset.car, true); });
}
date.addEventListener('focus', refreshCalendar);
date.addEventListener('click', () => {
  if (date.showPicker) {
    try { date.showPicker(); } catch { /* The native date field still works on iOS and in embedded browsers. */ }
  }
});
service.addEventListener('change', () => {
  const transfer = service.value.startsWith('Antar jemput');
  if (transfer && duration.value === '1 hari') duration.value = 'Sekali jalan';
  if (!transfer && ['Sekali jalan', 'Pulang pergi'].includes(duration.value)) duration.value = '1 hari';
});
form.addEventListener('input', updateOptions);
form.addEventListener('change', updateOptions);
form.addEventListener('submit', event => {
  event.preventDefault();
  if (!form.reportValidity()) return;
  window.open(whatsappUrl(unit.value), '_blank', 'noopener,noreferrer');
});
function sync() {
  refreshCalendar();
  updateOptions();
}
window.addEventListener('pageshow', sync);
window.addEventListener('focus', sync);
sync();


// The original service flyer remains accessible as a direct link without JavaScript.
const poster = document.getElementById('poster');
const posterLink = document.getElementById('poster-link');
if (poster.showModal) {
  posterLink.addEventListener('click', event => {
    event.preventDefault();
    poster.showModal();
  });
  poster.addEventListener('click', event => {
    if (event.target === poster) poster.close();
  });
}

