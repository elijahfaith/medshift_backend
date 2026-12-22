/** [name, state, latitude, longitude]. Centre points, close enough for a "jobs near" search. */
const AREAS: [string, string, number, number][] = [
  ['Lagos', 'Lagos State', 6.5244, 3.3792],
  ['Ikeja', 'Lagos', 6.6018, 3.3515],
  ['Lekki', 'Lagos', 6.4478, 3.4723],
  ['Victoria Island', 'Lagos', 6.4281, 3.4219],
  ['Ikoyi', 'Lagos', 6.452, 3.435],
  ['Yaba', 'Lagos', 6.5095, 3.3711],
  ['Surulere', 'Lagos', 6.5, 3.35],
  ['Ajah', 'Lagos', 6.4667, 3.5667],
  ['Ikorodu', 'Lagos', 6.6194, 3.5105],
  ['Badagry', 'Lagos', 6.415, 2.8813],
  ['Epe', 'Lagos', 6.5841, 3.9834],
  ['Festac', 'Lagos', 6.4664, 3.2835],
  ['Apapa', 'Lagos', 6.4489, 3.359],
  ['Agege', 'Lagos', 6.6155, 3.323],
  ['Oshodi', 'Lagos', 6.5569, 3.3434],
  ['Maryland', 'Lagos', 6.572, 3.367],
  ['Gbagada', 'Lagos', 6.5531, 3.3858],
  ['Abuja', 'FCT', 9.0765, 7.3986],
  ['Wuse', 'Abuja', 9.079, 7.47],
  ['Garki', 'Abuja', 9.0333, 7.4833],
  ['Maitama', 'Abuja', 9.088, 7.495],
  ['Asokoro', 'Abuja', 9.043, 7.517],
  ['Gwarinpa', 'Abuja', 9.108, 7.411],
  ['Kubwa', 'Abuja', 9.153, 7.322],
  ['Lugbe', 'Abuja', 8.983, 7.37],
  ['Umuahia', 'Abia', 5.532, 7.486],
  ['Aba', 'Abia', 5.1066, 7.3667],
  ['Yola', 'Adamawa', 9.2035, 12.4954],
  ['Uyo', 'Akwa Ibom', 5.0377, 7.9128],
  ['Awka', 'Anambra', 6.2107, 7.0741],
  ['Onitsha', 'Anambra', 6.1498, 6.7857],
  ['Nnewi', 'Anambra', 6.0105, 6.9103],
  ['Bauchi', 'Bauchi State', 10.3158, 9.8442],
  ['Yenagoa', 'Bayelsa', 4.9247, 6.2642],
  ['Makurdi', 'Benue', 7.7322, 8.5391],
  ['Maiduguri', 'Borno', 11.8333, 13.15],
  ['Calabar', 'Cross River', 4.9757, 8.3417],
  ['Asaba', 'Delta', 6.198, 6.7319],
  ['Warri', 'Delta', 5.5167, 5.75],
  ['Abakaliki', 'Ebonyi', 6.3249, 8.1137],
  ['Benin City', 'Edo', 6.335, 5.6037],
  ['Ado-Ekiti', 'Ekiti', 7.6211, 5.2214],
  ['Enugu', 'Enugu State', 6.4584, 7.5464],
  ['Nsukka', 'Enugu', 6.8567, 7.3958],
  ['Gombe', 'Gombe State', 10.2897, 11.1673],
  ['Owerri', 'Imo', 5.4836, 7.0333],
  ['Dutse', 'Jigawa', 11.7562, 9.339],
  ['Kaduna', 'Kaduna State', 10.5105, 7.4165],
  ['Zaria', 'Kaduna', 11.0855, 7.7199],
  ['Kano', 'Kano State', 12.0022, 8.592],
  ['Katsina', 'Katsina State', 12.9908, 7.6018],
  ['Birnin Kebbi', 'Kebbi', 12.4539, 4.1975],
  ['Lokoja', 'Kogi', 7.8023, 6.7333],
  ['Ilorin', 'Kwara', 8.4966, 4.5421],
  ['Lafia', 'Nasarawa', 8.4939, 8.5157],
  ['Minna', 'Niger', 9.6139, 6.5569],
  ['Abeokuta', 'Ogun', 7.1475, 3.3619],
  ['Ijebu Ode', 'Ogun', 6.8206, 3.9173],
  ['Akure', 'Ondo', 7.2571, 5.2058],
  ['Osogbo', 'Osun', 7.7827, 4.5418],
  ['Ile-Ife', 'Osun', 7.4824, 4.5603],
  ['Ibadan', 'Oyo', 7.3775, 3.947],
  ['Ogbomoso', 'Oyo', 8.1335, 4.2436],
  ['Jos', 'Plateau', 9.8965, 8.8583],
  ['Port Harcourt', 'Rivers', 4.8156, 7.0498],
  ['Sokoto', 'Sokoto State', 13.0059, 5.2476],
  ['Jalingo', 'Taraba', 8.8937, 11.3596],
  ['Damaturu', 'Yobe', 11.747, 11.9608],
  ['Gusau', 'Zamfara', 12.1628, 6.6614],
];

const words = (text: string) =>
  text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

const areas = AREAS.map(([name, state, lat, lng]) => ({
  id: `area:${words(`${name} ${state}`).join('-')}`,
  description: `${name}, ${state}`,
  words: words(`${name} ${state} Nigeria`),
  location: { lat, lng },
}));

/** Matches when every typed word starts a word of the area, so "ikeja lag" finds Ikeja, Lagos. */
export function searchAreas(query: string) {
  const typed = words(query);
  if (!typed.length) return [];
  return areas
    .filter((a) => typed.every((t) => a.words.some((w) => w.startsWith(t))))
    .sort(
      (a, b) =>
        Number(b.words[0].startsWith(typed[0])) -
        Number(a.words[0].startsWith(typed[0])),
    )
    .slice(0, 5)
    .map(({ id, description }) => ({ id, description }));
}

export function areaLocation(id: string) {
  return areas.find((a) => a.id === id)?.location ?? null;
}
