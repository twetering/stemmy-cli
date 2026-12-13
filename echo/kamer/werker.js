// Geeft de microfoonsamples door aan de pagina (die ze naar 16 kHz omzet en live laat verstaan).
class Doorgeef extends AudioWorkletProcessor {
  process(inputs) {
    const kanaal = inputs[0] && inputs[0][0];
    if (kanaal) this.port.postMessage(kanaal.slice(0));
    return true;
  }
}
registerProcessor("doorgeef", Doorgeef);
