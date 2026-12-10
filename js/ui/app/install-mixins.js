/**
 * Mischt die Methoden der Mixin-Klassen (js/ui/app/*.js) in DartsApp.prototype.
 *
 * Die Mixins sind normale Klassen, damit ihre Methoden 1:1 wie im
 * ursprünglichen Klassenkörper geschrieben werden können. Kopiert werden die
 * Property-Deskriptoren (nicht aufzählbar, wie bei Klassenmethoden üblich).
 * Doppelte Methodennamen sind ein Programmierfehler und brechen sofort ab,
 * statt still eine andere Implementierung zu überschreiben.
 */
export function installMixins(targetClass, mixins) {
  const proto = targetClass.prototype;
  for (const mixin of mixins) {
    for (const name of Object.getOwnPropertyNames(mixin.prototype)) {
      if (name === 'constructor') continue;
      if (Object.prototype.hasOwnProperty.call(proto, name)) {
        throw new Error(`installMixins: ${targetClass.name}.${name} ist doppelt definiert (${mixin.name})`);
      }
      Object.defineProperty(proto, name, Object.getOwnPropertyDescriptor(mixin.prototype, name));
    }
  }
}
