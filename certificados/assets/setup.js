import { $, api, mostraStatus } from './common.js';
$('#f').addEventListener('submit', async (e) => {
  e.preventDefault(); const b = $('#ok'); b.disabled = true; mostraStatus($('#msg'), 'Configurando…');
  try {
    await api('/api/setup', { method: 'POST', json: { token: $('#token').value, nome: $('#nome').value, email: $('#email').value, senha: $('#senha').value } });
    $('#f').hidden = true; $('#pronto').hidden = false;
  } catch (err) { mostraStatus($('#msg'), err.message, 'erro'); b.disabled = false; }
});
