// Illustrative conversations for the tab previews. Routing and installation use the
// original metadata. No user messages, audio or preferences are read by these examples.
export function example(skill) {
  switch(skill.id){
    case 'response-preferences': return `<div class="sample-chat">
      <div class="sample-bar"><i></i><i></i><i></i><span>Release notes</span></div>
      <div class="sample-text"><p>In response to</p><strong>Did the update go live?</strong>
      <p><b>⮑</b> <u>Yes, version 2 is live.</u> The download page still shows the old screenshot.</p>
      <p class="sample-cue">I’ll replace it and check the page again.</p></div></div>`
    case 'voice-mode-skill': return `<div class="sample-voice">
      <span>Live Voice</span><p>“Which train gets me there first?”</p>
      <svg viewBox="0 0 320 54" aria-hidden="true">${Array.from({length:62},(_,i)=>{
        const h=3+Math.abs(Math.sin(i*.41)*Math.sin(i*.91)*Math.sin(i*.053))*48
        return `<rect x="${5*i+5}" y="${27-h/2}" width="2.8" height="${h}" rx="1.4"/>`
      }).join('')}</svg><strong>The 8.15. It arrives at nine.</strong></div>`
    case 'recover-missed-speech': return `<div class="sample-recover">
      <span>Saved recording · 0:18</span>
      <div class="track" aria-hidden="true">${Array.from({length:78},(_,i)=>`<i class="pulse-${(i*7+Math.floor(i/3))%5}"></i>`).join('')}</div>
      <p>Send the draft <mark>after I check the numbers</mark> tomorrow.</p><small>Recovered from the recording</small></div>`
    case 'whats-next': return `<div class="sample-next">
      <span>Pinned chats</span><div>“What’s next?”</div>
      <strong>Finish the poster</strong><p>You’ve picked the photo. All that’s left is to confirm the date.</p></div>`
    case 'learned-user-preferences': return `<div class="sample-pref">
      <span>Reply preferences</span><p>“Give me the price first.”</p>
      <div><small>Next comparison</small><strong>£38 for the pair</strong><p>Delivery is included. The other pair costs £45.</p></div></div>`
    default: return ''
  }
}
