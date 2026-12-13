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

let activeSection = -1;
function markPosition() {
  const line = header.offsetHeight + 0.24 * window.innerHeight;
  let current = 0;
  sections.forEach((section, index) => {
    if (section.getBoundingClientRect().top <= line) current = index;
  });
  if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 3) {
    current = sections.length - 1;
  }
  header.classList.toggle('scrolled', window.scrollY > 4);
  if (current === activeSection) return;
  activeSection = current;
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
const {unit, date, duration, service, purpose} = form.elements;
const purposeField = document.getElementById('purpose-field');
const selfService = document.getElementById('service-self');
const selfPurpose = document.getElementById('self-purpose');
const selfQuote = document.getElementById('self-quote');
selfPurpose.closest('label').hidden = false;
const dateLabel = document.getElementById('date-label');
const zone = 'Asia/Jakarta';
const displayDate = new Intl.DateTimeFormat('id-ID', {
  day:'numeric', month:'short', year:'numeric', timeZone:zone
});
const calendar = new Intl.DateTimeFormat('sv-SE', {
  day:'2-digit', month:'2-digit', year:'numeric', timeZone:zone
});
const buttons = document.querySelectorAll('a[data-car]');
const driverQuote = document.getElementById('driver-quote');
const allInService = document.getElementById('service-all-in');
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
function whatsappUrl(id, direct = false, packageName = service.value) {
  const model = id ? vehiclesById.get(id) : 'mobil';
  const text = ['Halo AL Trans, saya ingin menyewa ' + model + ' di Purworejo.'];
  if (date.value) text.push('Tanggal sewa: ' + formattedDate());
  const note = packageName === selfService.value ? purpose.value.trim() : '';
  const route = ['Sekali jalan', 'Pulang pergi'].includes(duration.value);
  const includeTrip = !direct || date.value || duration.selectedIndex !== 0 || note;
  if (includeTrip && (!route || packageName === service.value)) {
    text.push((route ? 'Rute: ' : 'Durasi: ') + duration.value);
  }
  if (includeTrip || service.selectedIndex !== 0 || unit.value === id) text.push('Layanan: ' + packageName);
  if (note) text.push('Tujuan pemakaian: ' + note);
  text.push('', 'Boleh minta info ketersediaan dan total biayanya? Terima kasih.');
  return form.action + '?text=' + encodeURIComponent(text.join('\n'));
}
function updateLinks() {
  buttons.forEach(link => { link.href = whatsappUrl(link.dataset.car, true); });
  driverQuote.href = whatsappUrl(unit.value, false, allInService.value);
  selfQuote.href = whatsappUrl(unit.value, false, selfService.value);
}
function updateOptions() {
  const selfDrive = service.value === selfService.value;
  purposeField.hidden = purpose.disabled = !selfDrive;
  form.classList.toggle('self-drive', selfDrive);
  selfPurpose.value = purpose.value;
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
  updateLinks();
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
// Both lepas kunci entry points share a draft. Keep that text out of all
// other packages, even when switching back and forth between services.
function editPurpose(event) {
  const other = event.target === purpose ? selfPurpose : purpose;
  other.value = event.target.value;
  updateLinks();
}
form.addEventListener('input', event => {
  if (event.target === purpose) editPurpose(event);
  else updateOptions();
});
selfPurpose.addEventListener('input', editPurpose);
selfPurpose.addEventListener('change', editPurpose);
selfPurpose.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.isComposing) {
    event.preventDefault();
    selfQuote.click();
  }
});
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


// Compact service picker. Reuse the same descriptions and WhatsApp links
// as the desktop accordions, including the customer's current draft.
function setupServices() {
  const list = document.querySelector('.service-list');
  const columns = [...list.querySelectorAll('.service-column')];
  const rows = Math.max(...columns.map(column => column.childElementCount));
  const items = Array.from({length: rows}, (_, i) => columns.map(column => column.children[i])).flat().filter(Boolean);
  const choices = document.createElement('div');
  choices.className = 'service-choices';
  choices.setAttribute('role', 'group');
  choices.setAttribute('aria-label', 'Pilih layanan AL Trans');
  const controls = items.map((item, index) => {
    item.id = 'service-info-' + index;
    const control = document.createElement('button');
    control.type = 'button';
    control.setAttribute('aria-controls', item.id);
    const title = item.querySelector('summary').textContent.trim();
    const short = item.dataset.short || title;
    control.setAttribute('aria-label', title.toLowerCase().includes(short.toLowerCase()) ? title : short + ', ' + title);
    control.setAttribute('aria-expanded', String(item.open));
    const icon = item.querySelector('.service-icon').cloneNode(true);
    const label = document.createElement('span');
    label.textContent = short;
    control.append(icon,label);
    control.addEventListener('click', () => {
      const open = !item.open;
      items.forEach((panel, i) => {
        panel.open = open && panel === item;
        controls[i].setAttribute('aria-expanded', String(panel.open));
      });
      if (open) requestAnimationFrame(() => {
        if (item.open && item.getBoundingClientRect().bottom > window.innerHeight) {
          item.scrollIntoView({block:'nearest'});
        }
      });
    });
    item.addEventListener('toggle', () => control.setAttribute('aria-expanded', String(item.open)));
    choices.append(control);
    return control;
  });
  list.prepend(choices);
  list.classList.add('compact-ready');
  list.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !choices.offsetWidth) return;
    const current = items.findIndex(item => item.open);
    if (current !== -1) {
      items[current].open = false;
      controls[current].focus({preventScroll:true});
    }
  });
}
setupServices();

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

// One accessible set of testimonials, plus a visual copy to close the loop.
// Keep the native horizontal scroller when Web Animations isn't available.
function startReviews() {
  const viewport = document.getElementById('review-window');
  const track = viewport.querySelector('.review-track');
  const row = track.querySelector('.notes');
  const control = document.querySelector('.review-toggle');
  if (!track.animate || !window.ResizeObserver || row.children.length < 2) return;

  const duplicate = row.cloneNode(true);
  duplicate.setAttribute('aria-hidden', 'true');
  duplicate.inert = true;
  track.append(duplicate);
  viewport.classList.add('running');
  control.hidden = false;

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = motion.matches;
  let visible = true;
  let hovering = false;
  let drag = null;
  let animation, period, stride, inset, compact;
  const count = row.children.length;
  const wrap = n => ((n % period) + period) % period;

  function playState() {
    if (!animation) return;
    if (paused || hovering || drag || !visible || document.hidden) animation.pause();
    else animation.play();
  }
  function setPaused(value) {
    paused = value;
    control.toggleAttribute('data-paused', paused);
    control.setAttribute('aria-label', paused ? 'Putar testimoni' : 'Jeda gerakan testimoni');
    control.querySelector('span').textContent = paused ? 'Putar' : 'Jeda';
    playState();
  }
  // Keep one card before the first aligned position, including at the seam.
  function cardPosition() {
    return (viewport.getBoundingClientRect().left + inset - track.getBoundingClientRect().left) / stride;
  }
  function positionAt(card) {
    animation.currentTime = wrap((card - 1)*stride);
  }
  function sizeRow() {
    const previous = animation ? cardPosition() : 0;
    animation?.cancel();
    period = row.getBoundingClientRect().width;
    if (!period) return;
    stride = period / count;
    const cardWidth = row.firstElementChild.getBoundingClientRect().width;
    const width = viewport.clientWidth;
    const columns = Math.max(1, Math.min(3, Math.floor((width + stride - cardWidth) / stride)));
    inset = (width - (columns-1)*stride - cardWidth)/2;
    compact = columns === 1;
    const frame = (card, offset) => ({
      transform: 'translate3d(' + (inset - (card+1)*stride) + 'px,0,0)', offset
    });
    const frames = [];
    if (compact) {
      // On a phone, hold one full quote for four seconds before sliding left.
      for (let i=0; i<count; i++) {
        frames.push(frame(i, i/count), {
          ...frame(i, (i+.72)/count), easing:'cubic-bezier(.4,0,.2,1)'
        });
      }
    } else {
      frames.push(frame(0,0));
    }
    frames.push(frame(count,1));
    animation = track.animate(frames,{duration:period, iterations:Infinity});
    animation.playbackRate = compact ? stride/5600 : .032;
    positionAt(compact ? Math.round(previous) : previous);
    playState();
  }
  function align(step = 0) {
    positionAt(Math.round(cardPosition()) + step);
  }

  control.addEventListener('click', () => {
    hovering = false;
    setPaused(!paused);
    if (paused && compact) align();
  });
  viewport.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      setPaused(true);
      align(event.key === 'ArrowRight' ? 1 : -1);
    } else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      control.click();
    }
  });
  viewport.addEventListener('pointerenter', event => {
    if (event.pointerType === 'mouse') { hovering = true; playState(); }
  });
  viewport.addEventListener('pointerleave', () => { hovering = false; playState(); });
  viewport.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    drag = {id:event.pointerId, x:event.clientX, start:cardPosition(), moved:false};
    viewport.setPointerCapture(event.pointerId);
    playState();
  });
  viewport.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const delta = drag.x - event.clientX;
    if (Math.abs(delta) > 5) drag.moved = true;
    if (!drag.moved) return;
    if (compact) track.style.translate = -delta + 'px 0';
    else positionAt(drag.start + delta / stride);
  });
  function release(event) {
    if (drag?.id !== event.pointerId) return;
    const {moved,start,x} = drag;
    drag = null;
    if (compact && moved) {
      const current = cardPosition();
      const distance = x - event.clientX;
      let target = Math.round(current);
      if (event.type === 'pointerup' && Math.abs(distance) > 36 && target === Math.round(start)) {
        target += Math.sign(distance);
      }
      track.style.translate = '';
      positionAt(target);
      if (!motion.matches) {
        track.animate([{translate:(target-current)*stride+'px 0'}, {translate:'0px 0'}],
          {duration:240, easing:'ease-out'});
      }
    }
    if (event.type === 'pointerup' && !moved && event.pointerType !== 'mouse') {
      setPaused(!paused);
      if (paused && compact) align();
    } else {
      playState();
    }
  }
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(type => {
    viewport.addEventListener(type, release);
  });
  motion.addEventListener('change', () => setPaused(motion.matches));
  document.addEventListener('visibilitychange', playState);
  sizeRow();
  setPaused(paused);
  const resize = new ResizeObserver(sizeRow);
  resize.observe(viewport);
  resize.observe(row);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      playState();
    }).observe(viewport);
  }
}
startReviews();
