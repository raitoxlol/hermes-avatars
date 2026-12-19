/** The genres Customize offers. Any other emoji can be typed or pasted. */
export const PACKS = [
  ['Faces', '😀 Grin,😎 Cool,🤩 Starstruck,😂 Crying laughing,🥹 Touched,😍 Love,😏 Smirk,🤔 Thinking,😴 Sleepy,🥶 Frozen,🤯 Mind blown,🫠 Melting,🤠 Cowboy,🤑 Money,😈 Devil,🤡 Clown,😺 Cat,💩 Poop'],
  ['Animals', '🐶 Dog,🐱 Cat,🦊 Fox,🐼 Panda,🐸 Frog,🐵 Monkey,🦁 Lion,🐯 Tiger,🐻 Bear,🐰 Bunny,🐨 Koala,🐷 Pig,🦄 Unicorn,🐙 Octopus,🦖 T-Rex,🐢 Turtle,🐧 Penguin,🦋 Butterfly,🐝 Bee,🐳 Whale,🦆 Duck,🦉 Owl,🐲 Dragon,🦥 Sloth'],
  ['Food', '🍕 Pizza,🍔 Burger,🌮 Taco,🍟 Fries,🍩 Donut,🍪 Cookie,🧁 Cupcake,🍦 Ice cream,🍉 Watermelon,🍓 Strawberry,🍑 Peach,🍋 Lemon,🥑 Avocado,🍄 Mushroom,🍞 Bread,🧀 Cheese,🍣 Sushi,🍿 Popcorn,🧋 Boba,☕ Coffee,🍳 Egg,🌶️ Chili'],
  ['Space', '🚀 Rocket,🛸 UFO,🪐 Planet,🌍 Earth,🌙 Moon,🌝 Full moon,🌞 Sun,⭐ Star,🌟 Glowing star,☄️ Comet,🛰️ Satellite,🔭 Telescope,👽 Alien,👾 Invader,🤖 Robot,🌌 Galaxy'],
  ['Spooky', '👻 Ghost,💀 Skull,🎃 Pumpkin,🧟 Zombie,🧛 Vampire,👹 Ogre,👺 Goblin,🕷️ Spider,🦇 Bat,⚰️ Coffin,🕯️ Candle,🔮 Crystal ball,🧙 Wizard,🪦 Gravestone,🌚 Dark moon,🩸 Blood'],
  ['Nature', '🔥 Fire,⚡ Lightning,❄️ Snowflake,🌈 Rainbow,☁️ Cloud,💧 Drop,🌊 Wave,🌵 Cactus,🌸 Blossom,🌻 Sunflower,🌹 Rose,🍀 Clover,🌲 Tree,🌴 Palm,🍁 Maple leaf,🌋 Volcano,⛄ Snowman,🪨 Rock'],
  ['Play', '🎮 Controller,🕹️ Joystick,🎲 Dice,🎯 Target,🏀 Basketball,⚽ Football,🎸 Guitar,🎧 Headphones,🎨 Palette,🧩 Puzzle,🪩 Disco ball,🎈 Balloon,🎁 Gift,🏆 Trophy,🧸 Teddy,🛹 Skateboard,🎬 Clapper,🎤 Microphone'],
  ['Things', '💎 Gem,👑 Crown,❤️ Heart,💡 Idea,💰 Money bag,🧠 Brain,👀 Eyes,💻 Laptop,📦 Package,🔒 Lock,🔑 Key,🧲 Magnet,⏰ Alarm clock,📚 Books,🗿 Moai,💣 Bomb,🛡️ Shield,🧪 Test tube,🚗 Car,✈️ Plane']
].map(([genre, list]) => ({ genre, items: list.split(',').map(x => ({ char: x.slice(0, x.indexOf(' ')), name: x.slice(x.indexOf(' ') + 1) })) }))
