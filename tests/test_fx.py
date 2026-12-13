"""Check cue waveforms and game transitions without a physical sound device."""

import os, asyncio, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from aiohttp.test_utils import TestServer
import server
from playwright.async_api import async_playwright


async def main():
    async with TestServer(server.make_app()) as srv, async_playwright() as pw:
        browser = await pw.chromium.launch(
            executable_path=os.getenv("CHROMIUM_PATH"), args=["--no-sandbox"]
        )
        p = await browser.new_page()
        errors = []
        p.on("pageerror", lambda e: errors.append(str(e)))
        await p.goto(str(srv.make_url("/")))
        levels = await p.evaluate("""async()=>{
    let peaks={}
    for(let key of ['join','round','pulse','reveal','win','lose','mute']){
      audio=new OfflineAudioContext(1,48000,32000)
      master=audio.createGain();master.connect(audio.destination)
      sound=key!=='mute';tone(key==='mute'?'round':key)
      const samples=(await audio.startRendering()).getChannelData(0)
      peaks[key]=samples.reduce((n,v)=>Math.max(n,Math.abs(v)),0)
      if(key==='pulse')for(let index of [0,5440])if(!samples.slice(index,index+3000).some(x=>Math.abs(x)>.025))throw Error('Missing beat')
    }
    audio=master=null;sound=true
    return peaks
  }""")
        assert levels.pop("mute") == 0 and all(
            0.02 < v < 1 for v in levels.values()
        ), levels
        await p.evaluate("""()=>{
    window.events=[];window.realTone=tone;tone=(k)=>events.push(k)
    window.marker=performance.timeOrigin
    document.querySelector('main').innerHTML='<div id="timer"></div>'
    state={deadline:0};clockOffset=0
    for(let j=5;j>=1;j--){state.deadline=Date.now()/1000+j-.1;tick();tick()}
    if(events.filter(x=>x==='pulse').length!==5)throw Error('countdown')
    state=null
    cuePhase({phase:'reveal'});cuePhase({phase:'result',round:1,impostor:false,result:{caught:true,impostors:['رسّام'],portraits:[8]}})
  }""")
        await p.wait_for_timeout(1330)
        assert (
            await p.locator(".verdict").count()
            and await p.locator(".confetti").count() > 0
        )
        assert await p.evaluate(
            "events.includes('round')&&events.includes('win')&&events.includes('reveal')&&marker===performance.timeOrigin"
        )
        await p.screenshot(path="DoodleClub_verdict.png")
        await p.evaluate(
            """()=>{cuePhase({phase:'final',spectator:true,round:1,result:{caught:true}})}"""
        )
        assert "رسّام" not in await p.inner_text(".verdict")
        await p.emulate_media(reduced_motion="reduce")
        await p.evaluate("cuePhase({phase:'album'})")
        assert await p.locator(".confetti,.verdict").count() == 0 and not errors, errors
        print(
            "PASS audio peak levels",
            levels,
            "double heartbeat x5, mute, win, anonymous verdict, reduced motion",
        )
        await browser.close()


asyncio.run(main())
