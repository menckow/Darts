/**
 * Setup-Enhancer: Stellt die Match-Konfiguration als Modus-Karten und Options-Chips dar.
 *
 * Die nativen <select>-Felder bleiben die einzige Datenquelle (app.js liest sie unverändert aus).
 * Karten & Chips setzen nur deren Wert und lösen ein `change`-Event aus, damit bestehende
 * Handler (Modus-Sektionen, 121-/Count-Up-Untergruppen) weiter funktionieren.
 */

const MODE_META = {
  X01: { title: 'X01', desc: '301 – 901, In- & Out-Regeln' },
  CRICKET: { title: 'Cricket', desc: '15 – 20 & Bull, Cut-Throat' },
  JDC_CHALLENGE: { title: 'JDC Challenge', desc: '3-Phasen-Benchmark' },
  CHECKOUT_121: { title: '121 Ladder', desc: 'Finish-Training ab 121' },
  CATCH_40: { title: 'Catch 40', desc: 'Finishes 61 – 100' },
  BOBS_27: { title: "Bob's 27", desc: 'Doppel-Training' },
  COUNT_UP: { title: 'Count-Up', desc: 'Power-Scoring' },
  AROUND_THE_CLOCK: { title: 'Around the Clock', desc: '1 – 20 + Bull' },
  KILLER: { title: 'Killer', desc: 'Leben & Elimination' },
  HALVE_IT: { title: 'Halve-It', desc: 'Nullrunde halbiert' },
  SHANGHAI: { title: 'Shanghai', desc: 'Party mit Instant-Win' }
};

const stripEmoji = (text) => String(text || '')
  .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{2190}-\u{21FF}]/gu, '')
  .trim();

export class SetupEnhancer {
  constructor(form) {
    this.form = form;
    this.modeSelect = form ? form.querySelector('#setup-game-mode') : null;
    this.modePicker = form ? form.querySelector('#mode-card-picker') : null;
    this.chipGroups = new Map(); // select -> container
  }

  init() {
    if (!this.form) return;
    this.buildModeCards();
    this.form.querySelectorAll('select[data-chips]').forEach((sel) => this.buildChips(sel));
    this.syncAll();
  }

  buildModeCards() {
    if (!this.modeSelect || !this.modePicker) return;
    this.modeSelect.classList.add('is-enhanced');
    this.modeSelect.tabIndex = -1;
    this.modeSelect.setAttribute('aria-hidden', 'true');

    const fragment = document.createDocumentFragment();
    const groups = this.modeSelect.querySelectorAll('optgroup');
    const sources = groups.length ? Array.from(groups) : [this.modeSelect];

    sources.forEach((group) => {
      const section = document.createElement('div');
      section.className = 'mode-card-group';
      if (group.label) {
        const heading = document.createElement('p');
        heading.className = 'mode-card-group-title';
        heading.textContent = stripEmoji(group.label).replace(/\s*&amp;\s*/g, ' & ');
        section.appendChild(heading);
      }
      const grid = document.createElement('div');
      grid.className = 'mode-card-grid';

      group.querySelectorAll('option').forEach((opt) => {
        const meta = MODE_META[opt.value] || { title: stripEmoji(opt.textContent), desc: '' };
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'mode-card';
        card.dataset.value = opt.value;
        card.setAttribute('aria-pressed', 'false');
        card.innerHTML = `<span class="mode-card-title"></span><span class="mode-card-desc"></span>`;
        card.querySelector('.mode-card-title').textContent = meta.title;
        card.querySelector('.mode-card-desc').textContent = meta.desc;
        card.addEventListener('click', () => this.setValue(this.modeSelect, opt.value));
        grid.appendChild(card);
      });

      section.appendChild(grid);
      fragment.appendChild(section);
    });

    this.modePicker.replaceChildren(fragment);
    this.modeSelect.addEventListener('change', () => this.syncModeCards());
  }

  buildChips(select) {
    const group = document.createElement('div');
    group.className = 'chip-group';
    group.setAttribute('role', 'group');
    const label = select.id ? this.form.querySelector(`label[for="${select.id}"]`) : null;
    if (label) {
      if (!label.id) label.id = `${select.id}-label`;
      group.setAttribute('aria-labelledby', label.id);
    }

    Array.from(select.options).forEach((opt) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip-option';
      chip.dataset.value = opt.value;
      chip.setAttribute('aria-pressed', 'false');
      chip.textContent = opt.dataset.short || stripEmoji(opt.textContent).replace(/\s*\(.*\)\s*$/, '');
      if (opt.dataset.short && opt.textContent.trim() !== opt.dataset.short) {
        chip.title = stripEmoji(opt.textContent);
      }
      chip.addEventListener('click', () => this.setValue(select, opt.value));
      group.appendChild(chip);
    });

    select.classList.add('is-enhanced');
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');
    select.insertAdjacentElement('afterend', group);
    this.chipGroups.set(select, group);
    select.addEventListener('change', () => this.syncChips(select));
  }

  setValue(select, value) {
    if (select.value !== value) {
      select.value = value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      this.syncAll();
    }
  }

  syncModeCards() {
    if (!this.modePicker || !this.modeSelect) return;
    this.modePicker.querySelectorAll('.mode-card').forEach((card) => {
      const on = card.dataset.value === this.modeSelect.value;
      card.setAttribute('aria-pressed', on ? 'true' : 'false');
      card.classList.toggle('is-selected', on);
    });
  }

  syncChips(select) {
    const group = this.chipGroups.get(select);
    if (!group) return;
    group.querySelectorAll('.chip-option').forEach((chip) => {
      const on = chip.dataset.value === select.value;
      chip.setAttribute('aria-pressed', on ? 'true' : 'false');
      chip.classList.toggle('is-selected', on);
    });
  }

  syncAll() {
    this.syncModeCards();
    this.chipGroups.forEach((_, select) => this.syncChips(select));
  }
}
