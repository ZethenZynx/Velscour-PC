// Authored death dialogue and compact, per-character shuffle history.
// Saves contain only stable dialogue IDs; the full text stays in this library.
const lines = {
  arrogance: [],
  humor: [],
  sinister: [],
  enemy: [],
  boss: [],
  creature: {},
  circumstance: [],
};

// Entries are intentionally stored as complete lines rather than generated from templates.
const entries = [];

function add(category, texts, group = '') {
  const offset = entries.filter((entry) => entry.category === category && (category !== 'creature' || entry.group === group)).length;
  for (let i = 0; i < texts.length; i++) {
    const id = `${category}_${group ? `${group}_` : ''}${String(offset + i + 1).padStart(3, '0')}`;
    entries.push({ id, category, group: group || null, text: texts[i], speaker: category === 'enemy' || category === 'boss' ? 'enemy' : 'velscour' });
    if (category === 'creature') (lines.creature[group] ||= []).push(id);
    else lines[category].push(id);
  }
}

function addLines(category, source, group = '') {
  const texts = source.trim().split('\n').map((line) => line.trim()).filter(Boolean);
  const existing = entries.filter((entry) => entry.category === category).length;
  const limit = Math.max(0, (DEATH_TAUNT_COUNTS[category] || 0) - existing);
  add(category, texts.slice(0, limit), group);
}

export const DEATH_TAUNT_COUNTS = Object.freeze({ arrogance: 250, humor: 150, sinister: 100, enemy: 100, boss: 100, creature: 200, circumstance: 100 });

addLines('arrogance', `
You mistook persistence for power, little mortal.
That was your finest blow? I have endured colder rain.
You climbed so far merely to kneel here.
I expected a champion; the grave sent a petitioner.
Your courage arrived loudly and left quietly.
The abyss has judged you more swiftly than I would.
You brought a blade to a lesson in futility.
Even your shadow seems embarrassed to follow you.
I have seen tombstones make a stronger stand.
You challenged eternity with the reach of a mayfly.
Your legend ends where my patience began.
You wore confidence beautifully; it did not fit.
Such a grand ambition, carried by such small hands.
You crossed kingdoms to discover your own limits.
Did you imagine the darkness would yield to manners?
Your strength was promised in greater measure.
You came to unseat me and could not keep your footing.
I have conquered more formidable stains upon my floor.
The world gave you every warning; you gave it none.
Your courage is admirable when viewed from a distance.
You arrived armed, yet somehow entirely unprepared.
The throne remains mine; your argument lies beneath it.
You believed the songs. That was your first mistake.
Your finest achievement was reaching the room alive.
You have mistaken a long road for a worthy one.
I shall remember you as a brief interruption.
The prophecy promised a hero; it omitted the competent part.
You mistook my silence for uncertainty.
Your defiance lasted just long enough to amuse me.
I have met doors with greater resolve.
Your weapon was sharper than your judgment.
You came seeking dominion and found a floor.
No crown waits for the one who cannot stand.
Your ambition has outlived your ability by seconds.
You mistook the climb for proof you could finish it.
I expected a final struggle; you offered a formality.
You have not earned the right to disappoint me.
Your best plan was clearly to be here.
The grave accepts your application without an interview.
You mistook my attention for fear.
Such confidence, and not one sensible defense.
Your name shall fade before the blood does.
You made a noble entrance and an ordinary corpse.
The abyss does not reward effort, only survival.
You brought purpose; I brought the conclusion.
Your greatest rival was the distance between thought and action.
I have broken armies that fought with more conviction.
You reached the summit and forgot to become worthy.
Your last stand was a very short one.
You are no obstacle; merely evidence of one.
You wanted to change the world. It declined.
I have heard more persuasive pleas from dying candles.
Your journey was impressive; your ending was not.
You came to test my might and measured your own.
The brave fall forward; you fell into irrelevance.
Your armor made a fine promise it could not keep.
I have no use for a hero who cannot endure.
Your triumph was always more convincing in your imagination.
You mistook the door opening for an invitation.
How easily your certainty became silence.
The old kings had better instincts than you.
You challenged me with borrowed glory.
Your final blow nearly made me blink.
You are proof that ambition needs supervision.
The dark has no throne for the merely hopeful.
You brought every lesson except the useful ones.
Your courage deserves a better owner.
I have known statues with quicker reflexes.
You stood before me and called that a plan.
The path was long; your resistance was not.
You mistook survival until now for invincibility.
I have seen more threat in a cracked shield.
Your fate was sealed long before you noticed.
Even defeat expected more from you.
Your blade reached me only in the stories.
You wanted a worthy foe; you found an honest one.
Your promise of victory was poorly witnessed.
The darkness has no need to exaggerate your failure.
You entered as a conqueror and left as a caution.
The world will not miss its unfinished champion.
You have made a brave argument for staying dead.
I would applaud, but the effort was too brief.
Your resolve was polished; your timing was not.
You mistook noise for force.
You have fallen before the part that mattered.
The strongest thing you carried was your expectation.
You mistook a warning for a challenge.
Your every lesson ended at the same page.
I have been opposed by more troublesome furniture.
You were almost memorable.
The throne was never in danger; only your judgment.
You asked fate for a trial and received its answer.
Your weapon has survived you by a moment.
I could have spared you the suspense.
You are a footnote written in red.
Your cause was noble; your execution was not.
The world asked for a hero and received a visitor.
You have mistaken a wound for progress.
The abyss has swallowed better claims to greatness.
You lasted long enough to confirm my suspicion.
Your final effort was almost an argument.
You have done everything except win.
I watched your hope enter before you did.
Your courage was vast; your judgment was missing.
The mighty do not fall so quietly.
You proved that reaching me is not the same as facing me.
Your name may survive, if the insult is useful.
You are no rival, merely a recurring inconvenience.
You mistook my patience for a weakness.
The grave is the only audience you have left.
You have failed with admirable consistency.
I expected a battle; you supplied a demonstration.
Your fate needed no prophecy.
You could not carry the weight of your own legend.
The world made you a weapon and forgot the edge.
You have mistaken a borrowed blessing for mastery.
Your hope was loud enough to drown out reason.
You have made the same mistake with greater confidence.
I have no need to chase what cannot stand.
You looked upon eternity and blinked first.
Your final deed was to confirm the obvious.
I have dismissed stronger challengers without rising.
Your armor has outlasted its purpose.
You sought a throne and found your proper place.
The road ahead is closed; the road below is open.
Your resolve did not survive its first true test.
You mistook the quiet for a chance.
You were not the answer the world required.
Even now you are trying to make this meaningful.
Your victory was always a rumor.
I have no fear of a name carved on a grave.
You were brave enough to come and wise enough to stop.
The most dangerous thing about you was your certainty.
You have mistaken one more attempt for one better attempt.
No song can sharpen a dull conclusion.
You have failed to impress even the ashes.
Your legend ends in the same place as your judgment.
You called this destiny; I call it poor preparation.
You are a small answer to a very old question.
You reached my hall, not my level.
Your final hour was kinder than your ambition.
You have not made the darkness nervous.
The great hunter is now the quiet quarry.
I have seen greater threats in a child's nightmare.
You brought your whole strength. How disappointing.
Your purpose could not protect you from your choices.
You have confused being chosen with being capable.
I could have ended this sooner; you needed the lesson.
You have made a monument of wasted promise.
Your story was almost worth the interruption.
The old powers sent you; I sent you back.
You arrived at my feet with nothing to offer.
Your final act was surrender disguised as courage.
You have no place in the future I command.
You challenged a lord and met the lesson.
Your bravery was genuine; your threat was not.
I have broken stronger wills with a glance.
The last word belongs to those who remain.
You mistook the size of your quest for your importance.
Your ambition has found its natural boundary.
I am still waiting for the formidable part.
You crossed the threshold and forgot why.
Your finest defense was standing behind you.
You have brought no change, only another silence.
The grave will keep your secrets better than you did.
You fell before the story reached its point.
Your heart was willing; the rest was unconvincing.
The world may mourn you; I shall not.
You were the answer to a question no one asked.
You sought my weakness and exposed your own.
Your best strike was the one you never managed.
You have confused a brief reprieve with a chance.
I have outlived every hope you brought.
The abyss does not kneel to the ambitious.
You are not the first to fail here, only the latest.
The throne heard your challenge and remained unmoved.
Your presence was brief; your mistake was not.
You were promised glory by someone who never met me.
You have mistaken a cruel truth for a cruel surprise.
Your last breath has more force than your last blow.
You climbed toward greatness and stopped at me.
I will not remember the shape of your courage.
Your purpose ends where my power begins.
You made a fine entrance for an unworthy ending.
You have failed to make your death interesting.
The world has misplaced another would-be savior.
You have no answer for a force this old.
Your weapon is silent; my reign is not.
You came to conquer the dark and joined it instead.
You have mistaken stubbornness for a strategy.
Your ambition is now a matter for the worms.
I expected resistance, not a brief inconvenience.
You saw a monster and assumed it could be beaten.
You should have asked what happened to the last hero.
The gates opened for you; they shall close behind you.
Your courage was a candle in a storm.
Your final lesson was delivered without appeal.
You stand among failures, and still thought yourself different.
You thought the world waited for your return.
I have more patience than you have strength.
The grave has accepted stronger recommendations.
Your fall is the only certainty you brought.
You have mistaken the end of the road for a beginning.
You looked for a weakness and offered me one.
Your name is not enough to make you a threat.
You were brave enough to die for a poor idea.
You have made my victory seem almost effortless.
The dark had no need to hide from you.
Your final challenge was not worth answering.
You sought a legend and found its keeper.
You are the kind of hero history edits out.
Your defiance is now part of the floor.
You reached the end of your courage before the end of mine.
The abyss is not impressed by effort.
You have mistaken the attention of fate for favor.
I have seen the future; it has no room for you.
The world will move on without your permission.
Your fall was expected; your confidence was not.
You thought a sharp blade could solve an old evil.
The last thing you conquered was your own breath.
You came with a plan and left without one.
The throne remains, as do my standards.
You have given the grave another ordinary name.
I will outlast the memory of your best attempt.
You took a long road to arrive unready.
The battle was unequal; you were still the lesser half.
You trusted your strength where wisdom was required.
Your ending is less tragic than your confidence.
You have mistaken a setback for the whole tale.
You are a shadow of the hero you imagined.
I have heard your challenge; the stones heard it better.
The brave may die once; you have rehearsed it.
You have failed to make history pause.
Your hopes were heavy; your hands were empty.
You believed the world owed you a victory.
You found the one door that did not open.
Your best ally was the silence after you fell.
You have met a power you cannot outgrow.
The grave has finally found a use for your ambition.
You brought a thousand reasons and not one defense.
Your courage carried you here, and nowhere farther.
You have done well to reach this disappointment.
Your last breath was the strongest thing you offered.
You thought the dark would fear your name.
The world has lost a hope; I have lost no sleep.
You have made the impossible look routine.
The throne is older than your rebellion.
You were not the hero of this chapter.
Your final effort has answered every question.
You crossed the world to lose in my shadow.
You have the distinction of being wrong until the end.
I have seen doors make a more convincing stand.
You are not the first, and certainly not the last.
You mistook a pause in my attack for mercy.
The dark offered you a warning; you offered it a corpse.
Your finest quality was believing you could win.
You have run out of courage before I ran out of patience.
The world is full of heroes; I am full of graves.
You have made your final mistake beautifully.
I have no reason to learn your name.
Your challenge has been declined by your own body.
Even your defeat lacks the grandeur you promised.
You were certain of victory. I was certain of this.
The abyss has room for one more disappointment.
Your ambition was a fine cloak; it did not armor you.
You cannot claim the throne by falling near it.
You have not changed a thing.
Your story ends in a place you could not master.
The old darkness remains; the new hero does not.
You are finished, and I am barely begun.
Your final blow was delivered to your own hopes.
The world asked for courage; it got a corpse.
You have made my reign look merciful.
You are a lesson the living will ignore.
Your return was never guaranteed.
You mistook the last word for the last chance.
I shall allow your silence to speak for you.
You stood before me and learned the difference.
Your tale has reached the part where I stop listening.
The grave has better use for your stubbornness.
You came to end my reign. How quaint.
Your final moment was smaller than your boasts.
You have not earned a place in my memory.
I am unchanged; you are entirely gone.
You have lost more than the fight; you have lost the point.
Your last attempt has been entered into evidence.
The world still turns, despite your absence.
You have no claim on what survives you.
The abyss keeps what it is given.
Your courage has reached the end of its usefulness.
I have waited centuries for a worthy foe. You were not it.
Your fall was the only thing here that was certain.
You have made a poor bargain with mortality.
The dark is vast; your place in it is not.
Your last stand has become my smallest victory.
You mistook my shadow for an invitation.
You came to challenge the inevitable and lost.
Your strength was real; your judgment was fatal.
You have been weighed and found delightfully wanting.
The throne does not remember those who fail to reach it.
Your victory was always someone else's story.
You are gone; my kingdom remains.
You mistook a long life for a long future.
The dark has made room for your silence.
You have failed your cause with admirable speed.
You brought the world to my door and left it there.
Your end was written in every choice you made.
No amount of hope can make you formidable.
You tried to make your name immortal; the grave is indifferent.
Your final thought was probably the wrong one.
I have seen more resolve in a dying spark.
Your defeat was the easiest part of my night.
You have made the road safer by leaving it.
Your courage is gone; your consequence remains.
The dark has no use for your unfinished promises.
You have confused the will to fight with the power to win.
Your hand shook before mine ever needed to.
You are less a rival than a recurring lesson.
I have broken the brave; you merely arrived.
Your legacy is now a place to step.
The world will forget you before the blood dries.
You have met an end beyond your preparation.
Your ambition has finally found its grave.
Even the silence after your fall is unimpressed.
You have made the last mistake I expected.
Your defeat is a small thing in a long reign.
The darkness remains patient; you were not.
You brought a mortal answer to an immortal question.
Your name ends here; mine does not.
The grave has room for every unfinished hero.
You have fallen, and nothing has changed.
Your promise is broken; my throne is not.
You mistook my age for weakness.
You have reached the end of your usefulness.
The world had high hopes; I had higher standards.
Your courage was not enough to make you dangerous.
You will be remembered only by the thing that killed you.
You have made a poor end of a long journey.
The throne remains yours to imagine.
Your last fight is already forgotten.
You could not force the future to notice you.
The abyss accepts your defeat without ceremony.
You came seeking my downfall and found your own.
The last thing you conquered was the urge to run.
You are no longer a problem.
You have failed to make even death look grand.
Your voice is gone; my answer remains.
You can rest now; your ambition has done enough harm.
The throne will stand long after your courage is dust.
You were not the storm, only its debris.
Your rebellion has ended without consequence.
I shall remember this as a useful pause.
You thought the world ended at your sword's reach.
Your light has gone out; the dark has not noticed.
You brought a mortal pulse to a timeless war.
Your defeat was foretold by your first step.
You have become the warning you ignored.
The gate was the only thing here that welcomed you.
Your hope has made a fine offering.
You have failed, and I remain magnificently untroubled.
The world is not waiting for you to rise.
Your story has no chapter beyond this one.
You thought you could make me kneel. I watched you kneel.
You are proof that even legends can be poorly cast.
Your last breath has left no mark on eternity.
You brought no future with you.
I have outlasted better beginnings than yours.
You mistook the height of your climb for the depth of your strength.
Your final act was to make my point for me.
The grave is the only throne you can claim.
You have been defeated by a truth older than you.
The world did not end when you fell. Mine did not begin.
You have made a spectacle of your own limit.
Your strength was temporary; my patience was not.
The only thing you conquered was my brief attention.
You have returned to dust with unusual haste.
You were never meant to stand this close.
Your end has arrived precisely when it should.
You have no strength left to make this inconvenient.
The darkness has kept its promise; you have not.
Your defeat is an old story with a new name.
You are the final proof that hope is not armor.
I expected a challenge. You offered a confirmation.
Your footsteps stop here; mine continue.
You have failed to make the throne tremble.
The world has lost a fighter; I have lost nothing.
You are beyond saving and beneath remembering.
Your last breath was a poor answer to my silence.
You came to end the dark and joined its ranks.
You have fallen beneath a power that never looked down.
Your ambitions were taller than your footing.
The end has claimed what the beginning overpromised.
Your name is now a quiet detail.
You have given fate exactly what it expected.
Your defeat is complete; my reign is not.
You have reached the edge and mistaken it for victory.
You were only ever dangerous to yourself.
The grave will preserve your silence admirably.
You have not made me work for this.
Your last hope was an insult to probability.
You cannot outlive the thing you came to kill.
The world is unchanged, and so am I.
You have arrived at the end of your argument.
Your final effort has been met with indifference.
The throne heard you; it remained seated.
You brought fire to the abyss and burned alone.
You will not be missed by the darkness.
Your courage ended where your knowledge should have begun.
You have mistaken yourself for the exception.
You are no more than the cost of my patience.
The last page has no room for your return.
Your fall was not a tragedy; it was a correction.
You have done nothing but arrive too late.
You were a whisper against an ancient wall.
The world continues; your claim does not.
Your legend will need a kinder historian.
You have been defeated by the shape of things.
I remain what I was before you arrived.
You have not earned even the courtesy of surprise.
Your final stand was shorter than your shadow.
You have made the grave seem generous.
The dark has consumed brighter hopes than yours.
You came with destiny; you leave with dirt.
You were almost a threat in another lifetime.
Your last effort was more noise than consequence.
The abyss has swallowed your argument whole.
You have mistaken the end of fear for the beginning of victory.
Your final breath has no power over me.
The throne is still waiting for a real challenger.
You have been reduced to the answer you feared.
You are finished; the old night has barely stirred.
You have not changed the balance by falling.
Your purpose will not survive your absence.
You reached the dark and could not endure its answer.
The world can spare another failed savior.
Your defeat is the only thing you made certain.
You have failed to leave a mark worth keeping.
The dark remains; the brave are replaceable.
Your last attempt was the most predictable.
You have carried your ambition to its proper end.
I have no rival, only those who have not fallen yet.
Your final answer was silence.
The throne is mine; the floor is yours.
You have challenged a night that never ends.
Your name has no weight against my will.
You are gone, and the world has not noticed.
You have reached the end of your borrowed courage.
The grave accepts you without argument.
You will not be the last to misunderstand me.
You have mistaken survival for destiny.
Your final chapter was written in weakness.
You have become exactly what you feared.
You fell, and the ancient dark did not blink.
I shall continue; you shall be remembered briefly.
You are less than a footnote to eternity.
The darkness has no need to celebrate.
Your journey ends; my dominion does not.
You have been defeated, and the throne is bored.
You brought your best. It was not enough.
The world has lost its wager.
You have met the edge of your own legend.
Your fall was inevitable; your surprise was charming.
You came to make history and became its debris.
The abyss has claimed you without taking notice.
You have reached the end of what you can become.
I will remain when your memory has thinned.
You are not a loss the dark will mourn.
Your last strike was an apology.
You have brought the night one more quiet soul.
The throne is untroubled by your absence.
You have made your failure permanent.
Your courage has earned no exception.
You challenged the dark and learned it has no edge.
The world will carry on, unburdened by your plans.
You are not the one the prophecy intended.
Your strength could not persuade the grave.
You have done enough; the rest belongs to silence.
Your final breath has passed without consequence.
The dark is patient; your life was not.
You have reached a place beyond your worth.
Your death is the least surprising thing here.
You have failed to earn a second thought.
The crown remains beyond your grasp and beneath mine.
Your end is ordinary; my reign is not.
You have made eternity briefly less interesting.
The grave has reclaimed its misplaced ambition.
You have no victory to leave behind.
Your name is already fading from the stones.
The darkness knows better than to fear you.
You are finished, and I remain amused.
You have not made the old powers reconsider.
Your final act was to prove my patience finite.
You are the answer to no prayer I remember.
The world has more courage than you had time.
You have fallen beneath the weight of your own promise.
Your challenge has ended before it began.
The abyss is vast enough to forget you.
You have not earned a place beside my enemies.
Your last effort has joined the dust.
You are another candle extinguished by an older night.
The throne remains still; your world does not.
You have discovered the limit of your legend.
Your final struggle was not worth the wait.
The darkness has never needed your permission.
You came to end me; you ended only yourself.
The old night remains unchallenged.
You have run out of story.
Your fall has answered the question of your worth.
You are gone; I am still the consequence.
You have failed where every part of you mattered.
The dark is not impressed by a mortal's last breath.
You have left no wound upon the world.
Your name shall be forgotten before my next silence.
You are the smallest thing to fall in this hall.
Your ambition has been buried without ceremony.
You sought the end of evil and found yours.
You will not trouble this throne again.
You have been returned to the earth unfinished.
The world survives your absence with ease.
Your courage is now an old, useless tale.
You have fallen where lesser expectations belong.
The abyss has accepted your claim and rejected your suit.
I remain the answer to every brave beginning.
Your end has no power to change mine.
You have made the last mistake of your life.
The darkness has not even learned your name.
You thought the final blow would make you immortal.
Your defeat has passed almost unnoticed.
You are no more than a moment in my long night.
You have failed to reach the end you sought.
The world has no use for a fallen promise.
You have been silenced; the throne still speaks.
Your last hope has become the floor beneath me.
You have done nothing that eternity will keep.
The dark is still hungry; you are only its latest meal.
You came seeking an ending and found one for yourself.
Your fall has not interrupted my thought.
The throne will remember nothing of you.
You are the final answer to your own ambition.
You have been defeated beyond appeal.
Your life was a brief objection to my reign.
You have fallen, and the dark remains undefeated.
The world has lost a name; I have lost no sleep.
Your story ends, but my judgment does not.
You have proven the dark can wait longer than you.
You are gone; the old powers remain.
Your final act has made no difference.
The grave has finally quieted your grand designs.
You have no more strength to mistake for destiny.
The darkness has taken you without learning anything.
Your failure has reached the only ending it could.
You are lost to time, and I am its master.
You have offered your life for a door that stayed shut.
The throne has outlasted every hope like yours.
You have made your last claim upon this world.
Your silence is the most convincing thing you have said.
You came to claim the future; the past claims you.
The night remains, and it remembers no saviors.
Your final hour has arrived without ceremony.
You have fallen before the world could be saved.
The dark will not miss a challenger so slight.
You have left nothing for the living to inherit.
Your last defeat is your most permanent.
You are beyond my notice now.
Your end is a footstep in the halls of eternity.
You have lost the fight and the right to challenge me.
The abyss has closed its hand around your promise.
You have not earned the honor of being my enemy.
The throne will stand when your bones are dust.
You have become another silence in my kingdom.
Your final breath was a passing inconvenience.
You have offered your best and received the truth.
The dark has no reason to remember you.
You were never the threat you believed yourself to be.
Your failure is complete; my work continues.
You have been erased from the future you sought.
The old night has not ended; only you have.
You have joined the countless who mistook hope for strength.
Your end was only a matter of time.
The throne still waits, though you no longer can.
You have made your own legend a warning.
You will not be remembered by the powers you challenged.
The dark has swallowed greater dreams than yours.
You have reached the bottom of your resolve.
Your last word has been lost to the stones.
You have offered eternity a very small defeat.
The world will forget your courage before your absence.
You have fallen; my shadow remains.
Your end has made no dent in the night.
You are finished, and the throne is still mine.
You have failed to become the exception.
The abyss is full of those who were certain.
Your final effort is already beneath notice.
You have been defeated by what you refused to understand.
The dark has taken another name and changed nothing.
You have no future left to bargain with.
Your end was always waiting beneath your ambition.
You are gone; the grave is satisfied.
The throne has seen this ending too many times.
You have reached the end of your borrowed story.
Your death is the quiet answer to a loud promise.
You have fallen without moving the world.
The darkness outlasted your courage by centuries.
You have made yourself a memory no one needs.
Your final challenge has gone unanswered.
The old powers will not mourn you.
You have returned to the dust that sent you.
You are lost, while the night remains found.
Your last breath has passed into my keeping.
The grave is the only realm you could claim.
You have failed to make the throne look mortal.
The dark has closed around your unfinished purpose.
You are no longer part of the struggle.
Your final act has been dismissed.
You have fallen, and eternity continues.
The night has swallowed your promise whole.
You have not changed the ending.
The throne is patient; your life was brief.
You have joined the silence you feared.
Your defeat is another stone in my foundation.
You are gone, and the old night is still young.
The abyss remembers every failure and keeps none.
You have ended where your strength ran out.
The dark has not even paused to notice.
Your life has become a closed door.
You have left the world exactly as you found it.
The night continues beyond your final breath.
You have fallen beyond any useful lesson.
Your hope is buried; my reign is not.
You are another end beneath an endless throne.
The dark has claimed your name and kept its own.
You have reached the end of your defiance.
Your final answer has been silence.
You are gone; the ancient halls remain.
The abyss has swallowed your last intention.
You have left no mark worth guarding.
The throne will not notice its smallest challenger.
You have failed, and the night is unchanged.
Your last stand has become another shadow.
The dark has taken you without effort.
You have arrived at the end of your borrowed strength.
Your fall is final; my rule is not.
The grave has reclaimed its wandering hero.
You have not earned a place in the dark's memory.
Your defeat has passed into the old silence.
The world has continued without your consent.
You have ended, and the night endures.
The throne has no reason to remember your face.
You have become another forgotten beginning.
Your final breath belongs to the ages now.
The dark has closed its book upon you.
You have lost your final argument with fate.
The night has no end; your road did.
You have been judged by a power beyond appeal.
Your death is finished; my reign is not.
You are gone, and I remain unchanged.
The abyss has received all you had to offer.
Your final hope has joined the dark.
You have fallen into the place you feared.
The throne still stands above your silence.
You are finished; the ancient night is not.
Your story is over; the dark continues writing.
You have become the ending you could not prevent.
The grave has taken your promise and left the world.
You are no longer a question worth answering.
Your defeat has settled into the stones.
The darkness will outlast every name you carried.
You have reached the end of your mortal claim.
Your last moment has become part of my quiet.
The abyss has accepted you without ceremony.
You are gone; the throne has not moved.
Your final failure is now complete.
The night remembers only that you fell.
You have become another forgotten challenger.
The dark has taken your breath and kept its dominion.
You have not survived the truth you sought.
Your journey is over; eternity has barely begun.
You have fallen into my unending shadow.
The throne remains, and your claim is gone.
You are lost to the world that sent you.
The night has no need for your unfinished heroism.
You have become what the darkness expected.
Your fall was brief; my reign is vast.
The abyss has closed around your final thought.
You are silent now; the old powers are not.
Your end has passed into the keeping of stone.
You have given the dark another nameless victory.
The night will continue long after your legend fades.
You have reached the last edge of your life.
Your final breath has made no difference.
The throne has witnessed your end and remained unmoved.
You are gone; all that mattered remains.
The abyss has no use for a promise kept too late.
You have been forgotten by the time you challenged.
The dark remains victorious without remembering why.
Your story has ended beneath an endless night.
You have fallen into the silence that follows every boast.
The world goes on; your ambition does not.
You are no longer an interruption.
The night has accepted your last breath.
You have become another shadow at my feet.
The dark has outlasted your final hope.
Your end is certain; my throne is eternal.
You are finished, and I remain.
`);

addLines('humor', `
You have made the floor look almost dangerous.
I would applaud, but the grave has already closed its hands.
Was that your plan, or merely the part you rehearsed?
Your armor has survived you by several heartbeats.
Even the dust expected a better performance.
The healer will ask what happened; do spare us both the tale.
You fell with admirable confidence and dreadful timing.
I have seen a candle make a longer stand against the wind.
Perhaps next time bring a weapon that shares your ambition.
Your last maneuver was memorable for all the wrong reasons.
The foe scarcely had to interrupt its afternoon.
You have discovered the one position your shield cannot cover.
The battle is over. Your excuses may begin.
You fought like a hero in the opening verse of a tragedy.
The stones below you appear rather pleased with the result.
I shall appoint your corpse keeper of this excellent silence.
Your retreat was so brief it barely counts as a journey.
The enemy has won; at least one of you seems surprised.
That was less a duel than an unfortunate meeting.
I have seen frightened rats choose a better avenue.
Your final tactic was to become very still. Effective, if late.
The song of your deeds needs fewer verses now.
You have made a convincing argument for staying home.
Your courage outlasted your judgment by a generous margin.
There is no shame in falling. Yours was simply conspicuous.
The gravekeeper accepted your application without asking for references.
You have left the field in the most literal fashion.
Your foe may tell this story without exaggeration.
I expected a clash of legends, not a brief scheduling error.
Your final contribution was to test the floor's hardness.
The weapon remains in your hand. I admire its optimism.
You found the enemy's strongest attack and greeted it personally.
One might call that a bold strategy, with a very short footnote.
Your plan had several steps. You completed none of them.
The battle has ended before your better idea could arrive.
I shall have the bards omit the part where you fell first.
Your last stand was more of a last sit.
Even your shadow has taken a step away.
The foe has won a most effortless audience.
Your shield is intact. Your reputation requires repair.
You have made dying look like an involuntary bow.
That was a remarkably expensive way to learn the enemy's reach.
The battlefield is quiet again, thanks to your sudden cooperation.
Your final breath had more conviction than your final blow.
I would call that an escape, but the destination objects.
Your ambitions have been safely returned to sender.
That foe will dine well on the tale of your approach.
You entered like a conqueror and exited like a misplaced parcel.
The dark has received your report. It was brief.
I recommend a second opinion. The first one was fatal.
Your armor has begun the difficult task of looking disappointed.
The enemy scarcely noticed your dramatic entrance.
You have made a fine impression upon the stones.
Your timing was flawless, if your purpose was to be struck.
The next attempt may benefit from a beginning.
You had the right idea, somewhere behind the wrong one.
Your final strategy appears to have been a floor inspection.
I have seen more threatening invitations arrive in the post.
You have brought a fresh meaning to the phrase falling short.
The foe is already looking for a more interesting opponent.
Your last heartbeat did more work than your blade.
You are proof that a map cannot teach caution.
The grave has excellent manners; it never interrupts.
You have left your unfinished business in very capable hands. Mine.
Your victory was delayed by one inconvenient enemy.
I shall preserve your final expression for the court jesters.
At least your equipment will have a quieter owner soon.
The enemy's confidence has grown. Your contribution was generous.
You made a brave choice, and then several regrettable ones.
The floor was waiting. You were merely punctual.
I have seen a locked chest put up more resistance.
Your legacy begins with a very short warning label.
The creature is victorious; do try not to look so offended.
You have lost the argument, the duel, and your footing.
Your final blow was aimed at a more forgiving future.
The battlefield's most decisive movement was your collapse.
I would say you were outmatched, but you did help.
The enemy has earned its rest. You have earned a shovel.
Your courage was real. Your estimate of the foe was not.
That was a clean defeat, if one ignores the mess.
You have become the cautionary tale told before the door opens.
The foe has learned nothing; it was already correct.
Your last attempt at a dodge was beautifully theoretical.
An ambitious entry, a modest exit.
You have offered the enemy a lesson in patience: it waited, you fell.
The stones will remember you as a brief interruption.
I shall send condolences to your surviving expectations.
Your plan had merit, until the enemy became involved.
The foe has returned to its duties. You have not.
You left the fight before the fight could leave you.
The armorers will be pleased; their work was not the problem.
That was a valiant performance, tragically lacking a second act.
You have tested your limits. They have submitted a firm answer.
The enemy's victory was nearly as sudden as your confidence.
You fell so quickly that even fate missed the spectacle.
Your grave shall have a fine view of the mistake you made.
I would offer advice, but you seem beyond taking it.
The foe thanks you for the uncomplicated encounter.
You have finally stopped moving. A promising beginning.
`);
addLines('humor', `
Your defeat has arrived with impeccable timing and no witnesses.
`);

addLines('humor', `
You have made a poor case for immortality.
The enemy's aim was excellent; your invitation was better.
I shall tell the court you fell with grace. It will be a novelty.
Your last decision has become your most permanent one.
The foe may not know your name, but the floor does.
You have spared the enemy the trouble of a second strike.
Your battle cry was stirring. Your battle was not.
Perhaps your next life will bring a less ambitious route.
The gravekeeper has reserved a place for your confidence.
You are now an example of why doors should be approached carefully.
The enemy has won the room and your undivided attention.
That was not the triumphant return you imagined, was it?
The healer's fee would have been less than this lesson.
Your sword has filed a complaint about the company it keeps.
You found the one foe who could answer your introduction.
The battlefield has one fewer claimant and no fewer problems.
Your foe's victory speech will require very little editing.
That was a short campaign with an admirably clear ending.
You have given the enemy a story it will tell at no cost.
Your last step was the most decisive one you took.
The enemy's patience has been rewarded. Yours has not.
You have made an excellent case for learning to retreat.
Your final pose is dramatic; the circumstances are less so.
The stones have accepted your weight without complaint.
I would send a messenger, but you seem to have arrived already.
Your fortune has turned. It appears to have left without you.
The enemy has taken your measure and found it brief.
You are finished; your foe has not even warmed up.
The grave welcomes punctual guests, and you were exceptionally prompt.
Your weapon deserves a partner with a longer attention span.
I shall mark the map with a warning where you stopped.
The enemy did not need a plan. You supplied one by standing there.
You have ended the fight before your reputation could begin.
That was a close encounter, mostly for the enemy.
Your last effort was sincere. The result was less enthusiastic.
The foe may now return to its regularly scheduled menace.
You have learned the cost of confidence, payable in full.
Your final retreat has no further destination.
I shall describe your defeat as an experimental maneuver.
The enemy has won a prize: a very quiet challenger.
You spent your last breath more effectively than your last potion.
Your armor is ready for a more promising story.
The battlefield has concluded its review of your application.
You have mistaken a dangerous enemy for a conversation partner.
That attack was decisive, though perhaps not in your favor.
Your final lesson has no examination afterward.
The enemy looks pleased. You look elsewhere.
You have been promoted to guardian of the dirt.
The battle is settled; the floor has the final word.
I would call it a draw, but the enemy remains standing.
`);

addLines('sinister', `
The dark has learned the rhythm of your failing heart.
Your final breath belongs to the silence beneath the world.
Do not call for dawn; it has no claim here.
I will keep your name where the light cannot find it.
The shadows have made room for one more secret.
Your death is a door, and I hold the only key.
The cold you feel is the night closing its hand.
No prayer can reach the place where you are going.
The earth will hide what the world could not protect.
Your courage has gone quiet; mine has not begun.
Listen closely. That is eternity answering you.
I shall remain when every witness has turned to dust.
The darkness remembers your face, though it need not.
Your last light fades beneath an older hunger.
The grave is patient, and tonight it has been rewarded.
You have stepped beyond the reach of every promise.
The unseen things have heard you fall.
Your soul has crossed a threshold without a guard.
There is no road back from this particular silence.
The night does not mourn; it gathers.
Your final cry will be swallowed before it is born.
Something below has opened its eyes.
The dark has taken your measure and found you wanting.
Your bones will keep no secrets from the soil.
The flame inside you has found a colder master.
The world has lost its hold; the abyss has not.
Your name will fade, but your absence will serve me.
The silence after you is the sound I prefer.
You have fallen where even echoes refuse to follow.
The shadows are no longer behind you.
Your ending is only a beginning to the things below.
The final door has closed without a sound.
There will be no witness to soften your leaving.
The grave has received you with familiar hands.
Your last hope has been extinguished, not stolen.
The black between the stars has found a place for you.
Your heartbeat has ceased its argument with the night.
I can hear the world forgetting you already.
The dark beneath the stones is older than your fear.
Your body has become a warning the earth need not speak.
There is no warmth left to bargain with.
The abyss has answered your challenge in its own language.
Your spirit goes where no lantern can be carried.
The cold will preserve the lesson of your fall.
You have reached the border that cannot be crossed twice.
Night has claimed the last word.
The grave has no need to hurry now.
Your courage stands alone, and soon it will not stand.
The earth is ready to close over your unfinished vow.
Your final moment has been sealed in shadow.
I shall watch the dark take what remains.
There is no dawn in the place that waits for you.
Your footsteps end where the old hunger begins.
The world above will keep turning without your witness.
What waits below has heard the quieting of your blood.
You have become a whisper beneath the roots.
Your last defense has fallen, and the night advances.
The black tide has reached the shore of your life.
Your final thought has no path out of this place.
The shadows have closed their circle.
Nothing will call you back from the deep.
The cold earth has made its claim.
Your light was small, but the dark was patient.
The silence has learned your name.
Your last breath vanishes into a waiting dark.
The night has entered where your strength failed.
Your life has gone out like a sealed candle.
The grave has opened its ancient eye.
No star will mark the road you take.
You have fallen into the part of the dark that watches.
The earth receives you without asking your name.
Your final heartbeat has become an old echo.
I will keep the quiet you leave behind.
The veil has drawn close around your spirit.
Your last hope has passed beyond the reach of flame.
The darkness has no need to threaten what it already owns.
Your breath is gone; the shadow remains.
The deep has taken another voice from the world.
You have found a silence that cannot be broken.
The night is not finished with your story.
Your fall has fed a hunger older than kings.
The grave waits without mercy or malice.
Your last light has vanished from my hall.
The shadow at your feet has outlived you.
No wind will carry your final words away.
The dark has hidden the way you came.
Your blood cools beneath a watchful sky.
The deep places welcome you without ceremony.
You have been claimed by what no blade can reach.
Your name sinks into the well of night.
The grave closes; the world does not notice.
Your last defiance fades beneath the roots of the world.
The darkness keeps what the living abandon.
The last door opens inward.
Your journey ends under an unseeing sky.
Night has gathered everything you could not hold.
The silence is complete.
`);
addLines('sinister', `
The last trace of you has slipped beneath the earth.
The deep has closed its hand around your silence.
No echo will follow you beyond this threshold.
`);

addLines('enemy', `
You should have stayed beyond my reach.
Your guard opened; I merely accepted the invitation.
The ground is kinder than I am. Take your rest there.
You brought a weapon. I brought an answer.
Your strength ends here.
Your advance ends at this threshold.
Another intruder silenced.
Your footsteps were easy to follow.
You fought bravely. It changed nothing.
The path is clear again.
I have no use for your courage.
You should have turned back at the first sign.
Your armor failed where your judgment began.
The hunt is finished.
Your blood has paid the toll.
There is no room for you beyond this point.
You will not disturb us again.
The weak always mistake noise for resolve.
Your attack came too late.
I have ended stronger challengers than you.
You found the wrong enemy.
The watch is over. Your life with it.
I stand where you fell.
The dark road has claimed another traveler.
Your blade could not protect you.
You are no threat now.
The gate remains closed.
I know the sound a fighter makes when hope leaves.
You should have watched your flank.
The debt is settled in blood.
Your courage was not enough.
I have no pity to spend.
The battle is done. Keep still.
You cannot pass while I remain at this post.
I will remember the effort, not the outcome.
You made the final mistake.
Your strength has deserted you.
The intruder is quiet.
The ground takes what the blade leaves behind.
You should have brought more than a promise.
Your challenge has been answered.
I have defended this place before.
You will not rise against me again.
The trail ends here.
I have no fear of the fallen.
Your weapon has gone silent.
The sentry remains. You do not.
I warned you with steel. You chose not to listen.
The road belongs to us.
Your watch is ended.
The ruin has swallowed your last step.
You will trouble no one beyond this hall.
I offered no quarter, and you asked for none.
The next one will find your warning.
You should have kept your distance.
Your final strike never came.
There is no victory left for you to claim.
The door stays barred.
Your strength has run out before mine.
The hunt has found its end.
You cannot take this ground from me.
Your companions will hear of this place.
I have finished what the battle began.
The watch fires still burn. You do not.
The path remembers every fallen trespasser.
You are quiet at last.
The stones have received another offering.
I have turned back your advance.
Your last attempt was expected.
This place has outlived better warriors.
The gate has no place for your name.
You have no strength left to bargain with.
I have guarded this threshold through longer nights.
The enemy stands. That is the difference.
Your blade has found no answer.
The road closes behind you.
You have reached the limit of your strength.
I have seen this end before.
The watch continues without you.
Your final breath belongs to the dust.
You should have chosen a different path.
The hall is mine again.
I have nothing more to say to the fallen.
Your assault is broken.
The battle has left you behind.
No one passes while I stand.
The last word belongs to the victor.
You have no claim here.
The trail is clear of you now.
Your struggle has ended.
I remain at my post.
The ruin keeps its secrets.
You will not reach the inner chamber.
Your strength was spent in the wrong place.
I will keep the ground you tried to take.
The challenge is over.
The dead do not cross this threshold.
`);
addLines('enemy', `
The passage is mine to guard.
You have no strength left to challenge me.
The dust has claimed your answer.
`);

addLines('boss', `
You came to end a reign. You have ended only your own.
The throne has watched greater heroes fall.
Your challenge has become another mark upon my armor.
I have broken kingdoms with less effort than this.
The crown remains above you.
You mistook the final chamber for an invitation.
I have outlived every prophecy sent to kill me.
Your greatest blow has not disturbed my sleep.
You will not be remembered among my equals.
I have held this gate since your ancestors were dust.
The arena has watched your claim collapse beneath its oldest guardian.
Your name will not trouble the songs of my victory.
I have defeated the hope that carried you here.
The boss of this domain still stands.
You have reached my hall, not my limit.
Your army would have fared no better.
The final guardian has no need to kneel.
I have turned aside more certain fates than yours.
Your strike has ended nothing but your own advance.
You challenged a power that has buried its challengers.
The seal remains. Your strength does not.
You have met the will that shaped this ruin.
I have seen champions arrive with brighter futures.
This crown has survived sharper blades.
Your defeat will be carved beside the others.
I have guarded this threshold through ages of failure.
The last enemy you face is not the last thing I am.
You brought an ending; I have made it yours.
The great beast has fallen before. It has never stayed fallen.
Your resolve broke before my armor did.
I have consumed the courage of better challengers.
The sanctum remains forbidden to you.
I am the answer your quest was afraid to hear.
You have struck a legend and found stone beneath it.
Your victory was promised by a weaker oracle.
No hero has ever taken this seat from me.
The champion's mantle has returned to its owner.
I have watched ages pass from this very ground.
Your blade cannot divide the ancient from the eternal.
The high gate closes upon your ambition.
I have kept the old oath. You have not kept your life.
You came to break the curse and joined its history.
The ruler of this ruin remains unchallenged.
Your strongest moment has been measured and dismissed.
I have ended brighter stars than yours.
You cannot dethrone what the dark itself has crowned.
The guardian has not yielded.
Your attack reached me. Your purpose did not.
The final bell rings for you alone.
You have faced the master of this place and learned the difference.
The ancient power remains awake.
I have buried the names of every would-be slayer.
You have not earned the ending you sought.
The hollow king still claims his hall.
The bone throne has no room for a living rival.
Your assault has failed before the seals could tremble.
I remain the terror at the end of this road.
The wyrm's hunger has outlasted your courage.
Your last blow could not unmake a century.
The sovereign still commands this battlefield.
The sentinel has not forgotten its purpose.
You have lost to the thing your legends warned you of.
I have heard every oath your order ever swore.
Your banner falls; mine remains above the gate.
The heart of this realm still beats beneath my hand.
The conqueror has become a footnote.
You have not broken the seal, only yourself.
The oldest enemy has kept its oldest promise.
I stand where your victory was supposed to be.
Your fate has joined the record of this arena.
The colossus has no reason to remember you.
Your final strike was too small to trouble the deep.
I have defeated the future you came to deliver.
The tyrant's crown is not yours to claim.
The guardian spirit has outlasted your intrusion.
You have reached the end boss and the end of your strength.
The dark champion remains unbowed.
Your courage did not survive the second phase.
The lord of this domain has settled the matter.
I have ended the rebellion before it began.
The gatekeeper has kept the gate.
Your legend has met its final witness.
The ancient one remains older than your victory.
You have challenged the abyss and received its judgment.
The sovereign of the sands has taken another offering.
Your blade has failed to rewrite this realm.
The heart of the breach remains beyond your reach.
The crowned dead have welcomed you below.
Your final trial has given its answer.
I have crushed the hope that opened this chamber.
The tyrant has no successor.
Your name has been added to the defeated.
The final guardian stands between you and nothing.
Your victory has perished before its first breath.
The seat of power remains occupied.
The last word belongs to the one still standing.
`);
addLines('boss', `
The crown will remain upon my brow.
Your final trial has ended in my favor.
The ancient seal remains beyond your reach.
The last challenger has fallen.
`);

addLines('creature', `
The bones you faced have outlasted stronger hands.
Even a skeleton kept its footing longer than you.
The dead have learned patience; you have not.
That empty gaze saw your opening before you did.
The grave's oldest servants have claimed another guest.
Your blade found ribs, but not a way through.
The bone guard has returned to its watch.
You have joined the very ranks you failed to pass.
The skeleton's silence was a warning, not fear.
Its joints creaked less than your resolve.
The tomb kept its champion; it has taken you too.
The bones did not tire. You did.
The ossuary has room for one more name.
That skull saw your defeat coming.
You have fallen beneath a guard without a heartbeat.
The colossus has buried another challenger in its shadow.
Its empty armor remains more formidable than yours.
The bone archer needed only one clear line.
The crypt's sentry has returned to stillness.
The bones will not tell your story kindly.
The dead have kept their formation.
Your shield could not outlast a skeleton's patience.
The grave knight has lowered its blade again.
The bones have taken the measure of your courage.
The tomb remains guarded, and you remain below.
`, 'bone');
addLines('creature', `
The dead you faced have reclaimed their old advantage.
The wraith passed through every defense you trusted.
The ghoul's hunger has outlasted your vigilance.
You have fallen to a foe that never sleeps.
The restless one has returned to its endless watch.
Its cold touch has ended warmer lives than yours.
The dead are patient; the living make such hurried mistakes.
The revenant has found another name to carry.
Your torch went dark before the ghost did.
The ghoul followed the scent of your confidence.
The lich has preserved its reign and buried your challenge.
The wraith's silence was the last warning you received.
The undead have made their claim upon the passage.
Your warmth has become a feast for the forgotten.
The ghost has drifted back to its ancient sorrow.
The corpse that rose has outlasted the hero who fell.
The lich has measured your life in a single spell.
The restless dead have resumed their patient work.
You could not escape what had already died.
The night-stalker has returned to the dark between lamps.
The plague bearer has left you a colder kind of silence.
The forgotten dead have not forgotten how to fight.
The wight's hand has ended your argument.
Its hollow eyes watched your last effort pass.
The crypt's dead have gained one more quiet companion.
`, 'undead');
addLines('creature', `
The imp has returned to its mischief with your measure taken.
The demon's patience was greater than your protection.
Its claws have written the final line of your challenge.
The fiend has carried your courage into the fire.
The gargoyle has settled back upon its stone perch.
You have challenged the infernal and found no mercy there.
The demon's grin remains; your defiance does not.
The hellhound has followed your scent to its end.
The imp has stolen the last breath you were guarding.
Its burning gaze saw the weakness in your stance.
The devil's bargain required nothing from you but defeat.
The fiend has returned to its watch over the breach.
Your blade could not silence a creature born of flame.
The demon's work is done; its hunger is not.
The infernal beast has claimed this ground again.
You have fallen beneath a horned shadow.
The succubus has left your ambition without a pulse.
The imp's laughter is already lost in the rafters.
The demon has shut the gate with your final strike.
The hellspawn has returned to the heat below.
Your ward failed where its corruption began.
The fiend's wings have carried it beyond your reach.
The burning creature has no need to fear your ashes.
The abyssal stalker has passed over another broken oath.
Its flames endure; your warning does not.
`, 'demon');
addLines('creature', `
The beast has returned to its lair with no fear of you.
The hound tracked your weakness more faithfully than you did.
The spider has reclaimed its web and its quiet.
The scorpion's sting found the gap your armor left.
The wolf has outlasted the hunter who followed it.
The beetle's shell held where your guard failed.
You have been measured by a creature that hunts by scent.
The great worm has swallowed your path and your warning.
The bat has returned to the dark above your reach.
The predator has finished its brief pursuit.
The beast's claws have settled the matter.
The pack has learned that your courage has an edge.
The scorpion has buried its sting beneath the sand again.
The spider has spun another silence in its web.
The hound has returned to its master without a wound.
The serpent has coiled around the end of your journey.
The beetle has weathered your strongest blow.
The hunter has found a trail that ends with you.
The tusked beast has cleared its path.
The winged predator has risen above your final reach.
The pack did not need to outthink you.
The worm has left no road for your return.
The night cat has vanished with your last heartbeat.
The insect's mandibles have ended the contest.
The beast has gone still again, certain of its victory.
`, 'beast');

addLines('creature', `
The slime has gathered itself after taking you apart.
The ooze has swallowed the space where your plan stood.
The spore cloud has found lungs more vulnerable than its roots.
You have fallen to a thing without a single bone.
The mold has reclaimed the path you tried to cross.
The shroom's spores linger after your last breath.
The ooze has closed over another failed traveler.
The corrosive pool has outlasted your armor.
The fungus has returned to its patient spread.
Your blade sank into the slime and your strength followed.
The living mold has taken root where you fell.
The spore-born thing has made your breath its harvest.
The ooze has no face, yet it saw your opening.
The mire closes behind you without a ripple.
The slime has divided; your chances have not.
The growth beneath the stones has swallowed your last step.
The fungus waits again, fed by your haste.
The bog's pale bloom has ended your passage.
The green mass has settled over the ground you lost.
Your armor has dissolved more slowly than your courage.
The creeping mold has resumed its silent work.
The sporeling has returned to the place it guards.
The ooze has turned your strength into another stain.
The mire keeps its own counsel, and now it keeps you.
The living growth has consumed your final objection.
`, 'ooze');
addLines('creature', `
The elemental's force has outlasted your resistance.
The stone spirit has returned to the mountain's silence.
The storm has answered your challenge with its whole weight.
You have fallen beneath a flame without a hearth.
The frost warden has left the air colder than before.
The river's spirit has carried your last effort away.
The lightning-born hunter has vanished after its strike.
The earth elemental has settled where you could not stand.
The flame has consumed your ward and kept burning.
The wind spirit has passed beyond your final reach.
The crystal guardian remains whole.
The cold has made your armor part of the landscape.
The tempest has spent itself and left you still.
The molten thing has found the gap in your defense.
The storm-born sentinel has returned to its charge.
The mountain's will has pressed you into the dust.
The frost spirit has taken the warmth from your last breath.
The river elemental has flowed on without you.
The ember creature has returned to its hidden furnace.
The stone guardian has kept its ground.
The arcane current has ended your passage.
The sand spirit has buried the path you chose.
The thunder above has gone quiet; your heart followed.
The ice-born thing has left no warmth to answer it.
The elemental remains, bound to this place and untroubled.
`, 'elemental');
addLines('creature', `
The cultist's prayer has reached a darker ear than yours.
The zealot has defended its blasphemy with your blood.
The masked acolyte has returned to the rite you interrupted.
The ritualist has finished its work upon your courage.
The fanatic's faith has outlasted your guard.
The chosen one has made an offering of your defiance.
The priest has closed the circle around your final breath.
The cult has welcomed another silence into its sanctuary.
The chanting has resumed now that you cannot answer.
The heretic's blade has kept the old altar untouched.
The acolyte has returned to its place among the candles.
The summoner has found a willing sacrifice in your arrival.
The masked faithful has finished its watch.
The zealot has guarded its secret at your expense.
The rite continues; your interruption does not.
The cultist's eyes have turned back toward the altar.
The dark sermon has ended for you alone.
The blood on the floor has renewed their devotion.
The ritual circle remains unbroken.
The fanatic has resumed the verse you could not interrupt.
The temple keeps its servants; the road keeps you.
The summoner has closed the passage with your fall.
The masked preacher has spoken its last word to you.
The candles still burn above the faithful.
The cult's hidden god has accepted your silence.
`, 'cultist');
addLines('creature', `
The iron guardian has kept its ancient post.
The construct has outlasted the hands that built it.
The golem's stone frame has answered your strongest blow.
The clockwork sentinel has resumed its endless watch.
The animated armor has returned to its empty stance.
The carved guardian has not moved, and yet it has won.
The brass colossus has silenced another trespasser.
Your weapon rang against the construct; your courage did not.
The automaton has completed its command.
The clay guardian has returned to the dust it shaped.
The ironbound one has no heart to trouble.
The tower's stone servant has kept the stair.
The machine has recorded your failure and continued.
The forged sentinel has resumed its long vigil.
The golem has settled back into its warding place.
The hollow armor has no fear of the fallen.
The construct's task remains unfinished for others.
The guardian statue has outlasted your challenge.
The bronze watchman has returned to silence.
The old machine has closed its grip upon the passage.
The stone giant has kept the ground beneath it.
The guardian's gears turn on without your answer.
The iron shell has endured what your body could not.
The carved thing stands where you fell.
The construct has resumed its stillness, untouched by grief.
`, 'construct');

addLines('circumstance', `
The flame has taken the breath your armor could not save.
You have fallen where the fire found its way through.
The burning ground has claimed another careless step.
The blaze has outlasted your final resistance.
Your last light has joined the inferno.
The firestorm has left nothing for your courage to answer.
The cinders settle where your struggle ended.
The heat has closed around the end of your journey.
Your guard could not turn aside the consuming flame.
The furnace has taken its final offering.
`, 'fire');
addLines('circumstance', `
The cold has stilled the heart that challenged it.
You have fallen beneath a winter without an end.
The frost closed around you before help could come.
Your last warmth has vanished into the white silence.
The ice has kept the ground you could not hold.
The blizzard has erased your final steps.
Your blood has cooled beneath the old frost.
The frozen air has taken its due.
The rime has settled over your unfinished vow.
The cold has made a monument of your stillness.
`, 'cold');
addLines('circumstance', `
The lightning found you before the thunder could warn you.
You have fallen beneath a sky that does not forgive.
The storm's bright judgment left no time for a second thought.
The bolt has passed; your heartbeat has not returned.
The thunder has rolled on without its final witness.
The tempest has taken the ground from beneath you.
Your last spark has joined the storm.
The charged air has ended your passage.
The lightning has written its answer in a single flash.
The storm has moved on, indifferent to what it struck.
`, 'light');
addLines('circumstance', `
The poison has finished its quiet work.
Your strength faded before the venom did.
The blight has taken root where your courage failed.
You have fallen to a sickness that needed no blade.
The toxin reached your heart in time.
The corrupted air has closed your lungs.
The venom left no room for another breath.
The plague has claimed its latest traveler.
Your last heartbeat carried the poison farther.
The rot beneath the skin has reached its end.
`, 'poison');
addLines('circumstance', `
The arcane force has torn the last certainty from your grasp.
You have fallen beneath a power you could not name.
The spell's final syllable was your last warning.
The unseen force has closed around your spirit.
The rune has flared, and your path has ended.
The enchantment has outlasted the one who challenged it.
The arcane current has carried your last thought away.
The ward broke; the magic did not.
The old spell has found another answer in blood.
The unseen hand has ended your struggle.
`, 'arcane');
addLines('circumstance', `
The holy light has judged you without hearing your plea.
Your final breath has faded beneath the sacred flame.
The consecrated ground has rejected your last step.
The radiant strike has left no room for defiance.
The bell has sounded, and you have not answered.
The blessing turned against you at the threshold.
The light has passed; your shadow remains still.
The sacred fire has consumed your final hope.
The altar's power has ended your passage.
The bright judgment has gone on without you.
`, 'holy');
addLines('circumstance', `
The shadow has crossed your path and closed it.
You have fallen where the light could not follow.
The dark force has drawn the last warmth from you.
Your final breath has vanished into the veil.
The shadow's grasp has ended your resistance.
The void has swallowed the sound of your fall.
The darkness has taken what your armor could not keep.
The black tide has closed around your heart.
The night has made its claim through your shadow.
The veil has hidden the moment you fell.
`, 'shadow');
addLines('circumstance', `
The blood you spilled has answered with your own.
Your life has ebbed beneath the weight of the wound.
The red tide has reached the end of its course.
Your heartbeat has gone quiet beneath the crimson stain.
The wound has taken more than your strength could repay.
The blood has left you before the battlefield did.
Your final pulse fades beneath the iron taste of defeat.
The cut was small; the ending was not.
The red ground has received what your veins could not keep.
The wound has closed your story.
`, 'blood');
addLines('circumstance', `
The acid has eaten through the last of your protection.
The corrosive spray has left no strength to answer.
Your armor dissolved a moment before your courage.
The caustic mire has taken the path and the traveler.
The burning liquid has found every gap in your guard.
You have fallen where the ground itself rejects the living.
The acid has spent its fury; your body has not endured it.
The corrosive pool has closed over your final step.
The fumes have stolen the breath your shield could not save.
The bitter ground has claimed its due.
`, 'acid');
addLines('circumstance', `
The fall has ended where the stone began.
You have misjudged the ledge by one final step.
The drop was shorter than your remaining hope.
The ravine has received what the path could not hold.
Your footing failed above a very patient darkness.
The cliff has kept the ground below it.
You have fallen beyond the reach of your own hands.
The height has made a final answer of gravity.
The stones below have ended your descent.
Your last step has found no ground.
`, 'fall');
addLines('circumstance', `
The hazard has outlasted your chance to escape.
You have fallen to a danger with no face to blame.
The ruin has claimed you without raising a weapon.
The ground gave way, and the world followed.
The trap has completed the work it was built to do.
The storm, stone, and silence have closed around you.
No enemy stood before you; danger was already waiting.
The passage has taken its toll in the oldest fashion.
Your final step crossed a boundary you could not see.
The environment has kept its cruel promise.
`, 'hazard');

// CONTENT PROGRESS: arrogance 250/250; humor 150/150; sinister 100/100; enemy 100/100; boss 100/100; creature 200/200; circumstance 100/100.

const byId = new Map();
function indexEntries() { for (const entry of entries) byId.set(entry.id, entry); }

function cleanHistory(raw) {
  const valid = new Set(entries.map((entry) => entry.id));
  const used = Array.isArray(raw?.used) ? [...new Set(raw.used.filter((id) => valid.has(id)))].slice(-entries.length) : [];
  const recent = Array.isArray(raw?.recent) ? [...new Set(raw.recent.filter((id) => valid.has(id)))].slice(-24) : [];
  const decks = {};
  if (raw?.decks && typeof raw.decks === 'object' && !Array.isArray(raw.decks)) {
    for (const [key, deck] of Object.entries(raw.decks)) {
      if (!Array.isArray(deck)) continue;
      decks[key] = [...new Set(deck.filter((id) => valid.has(id)))].slice(0, entries.length);
    }
  }
  return { v: 1, used, recent, decks };
}

export function normalizeDeathTauntHistory(character) {
  if (!character || typeof character !== 'object') return;
  character.deathTaunts = cleanHistory(character.deathTaunts);
}

function shuffled(ids, random) {
  const copy = [...ids];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.max(0, Math.min(i, Math.floor(random() * (i + 1))));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function nextUnused(history, key, ids, random) {
  if (!ids?.length) return null;
  const used = new Set(history.used);
  let deck = history.decks[key] || [];
  while (deck.length && (used.has(deck[0]) || !ids.includes(deck[0]))) deck.shift();
  if (!deck.length) {
    const unused = ids.filter((id) => !used.has(id));
    if (!unused.length) return null;
    deck = shuffled(unused, random);
  }
  const recent = new Set(history.recent);
  let at = deck.findIndex((id) => !recent.has(id));
  if (at < 0) at = 0;
  const [id] = deck.splice(at, 1);
  history.decks[key] = deck;
  history.used.push(id);
  history.recent.push(id);
  history.used = history.used.slice(-entries.length);
  history.recent = history.recent.slice(-24);
  return byId.get(id) || null;
}

function allVelscourIds() { return entries.filter((entry) => entry.speaker === 'velscour').map((entry) => entry.id); }

function creatureGroup(arch) {
  const key = String(arch || '').toLowerCase();
  const aliases = {
    skeleton: 'bone', archer: 'bone', knight: 'bone',
    zombie: 'undead', ghoul: 'undead', wraith: 'undead', ghost: 'undead', lich: 'undead',
    imp: 'demon', demon: 'demon', gargoyle: 'demon', velscour: 'demon',
    spider: 'beast', bat: 'beast', hound: 'beast', worm: 'beast', scorpion: 'beast', beetle: 'beast',
    slime: 'ooze', shroom: 'ooze', elemental: 'elemental', eye: 'elemental', cultist: 'cultist', golem: 'construct', abomination: 'construct',
  };
  return aliases[key] || null;
}

function chooseCategory(history, category, random) {
  return nextUnused(history, category, lines[category], random);
}

function chooseVelscour(history, random) {
  const eligible = allVelscourIds();
  const selected = nextUnused(history, 'velscour-fallback', eligible, random);
  if (selected) return selected;
  // Only Velscour's own lines have been exhausted. Keep enemy lines in the
  // history while allowing the antagonist's full pool to reshuffle.
  const velscour = new Set(eligible);
  history.used = history.used.filter((id) => !velscour.has(id));
  history.decks = {};
  return nextUnused(history, 'velscour-fallback', eligible, random);
}

/** Select and persist one line at the instant a real death is recorded. */
export function selectDeathTaunt(character, source, info = {}, world = null, random = Math.random) {
  if (!byId.size) indexEntries();
  const history = cleanHistory(character?.deathTaunts);
  const actor = source?.owner || source;
  const arch = actor?.arch || actor?.archetype || actor?.kind || '';
  const boss = actor && (actor.boss === true || ['boss', 'raid', 'superboss', 'nemesis'].includes(String(actor.rank || '').toLowerCase()));
  const isEnvironmental = !actor || actor.environmental || actor.hazard || actor.isHazard;
  let selected = null;
  let actualSpeaker = false;

  if (actor?.canSpeak === true && (boss || actor.team === 'enemy')) {
    selected = chooseCategory(history, boss ? 'boss' : 'enemy', random);
    actualSpeaker = !!selected;
  }
  if (!selected && arch) {
    const group = actor?.deathTauntGroup || creatureGroup(arch);
    const speciesIds = group ? lines.creature[group] : null;
    if (speciesIds?.length) selected = nextUnused(history, `creature:${group}`, speciesIds, random);
  }
  if (!selected && isEnvironmental) {
    const circumstance = String(info?.el || info?.element || '').toLowerCase();
    const match = entries.filter((entry) => entry.category === 'circumstance' && entry.group === circumstance);
    if (match.length) selected = nextUnused(history, `circumstance:${circumstance}`, match.map((entry) => entry.id), random);
    else if (circumstance) {
      const hazard = entries.filter((entry) => entry.category === 'circumstance' && entry.group === 'hazard');
      selected = nextUnused(history, 'circumstance:hazard', hazard.map((entry) => entry.id), random);
    }
  }
  if (!selected) selected = chooseVelscour(history, random);

  if (!selected) selected = entries.find((entry) => entry.speaker === 'velscour') || entries[0];
  // Do not attribute a creature quote to a creature that is not explicitly
  // marked as speaking. Summons and environmental hazards are always Velscour's voice.
  const speaker = actualSpeaker && actor?.canSpeak === true ? (actor.name || actor.arch || 'Enemy') : 'Velscour';
  if (character && typeof character === 'object') character.deathTaunts = history;
  return Object.freeze({ id: selected.id, quote: selected.text, speaker, category: selected.category });
}

export function deathTauntEntries() { if (!byId.size) indexEntries(); return entries.map((entry) => ({ ...entry })); }

/** Pick one authored line without touching character death history. */
export function randomDeathTaunt(random = Math.random) {
  if (!byId.size) indexEntries();
  return entries[Math.min(entries.length - 1, Math.floor(random() * entries.length))] || null;
}

