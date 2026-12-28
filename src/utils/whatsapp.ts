export type ParentSalutation = 'Sir' | 'Mam' | 'Sir/Mam';

const FEMALE_FIRST_NAMES = new Set([
  'yuvarani', 'pavithra', 'ramya', 'indumathi', 'lakshmi', 'geetanjali', 'geethanjali',
  'kavitha', 'priya', 'divya', 'dhivya', 'anitha', 'kanimozhi', 'narmadha', 'saranya',
  'soundarya', 'makila', 'suba', 'subha', 'harini', 'deepa', 'deepika', 'revathi', 'revathy',
  'swathi', 'swathy', 'meena', 'meenakshi', 'meenatchi', 'pooja', 'sneha', 'shruti', 'shruthi',
  'sruthi', 'vidya', 'vidhya', 'nithya', 'nitya', 'aruna', 'uma', 'mala', 'rekha', 'latha',
  'sumathi', 'banu', 'bhanu', 'vani', 'devi', 'kala', 'radha', 'seetha', 'sita', 'geetha',
  'gita', 'jayanthi', 'jayanti', 'gayathri', 'gayatri', 'gayathiri', 'nandhini', 'nandini',
  'shobha', 'shoba', 'bhavani', 'padmini', 'nalini', 'malini', 'rohini', 'mohini', 'kalpana',
  'archana', 'vandana', 'sadhana', 'ranjani', 'sangeetha', 'sangeeta', 'sujatha', 'vasantha',
  'vasanthi', 'vijaya', 'shanthi', 'shanti', 'chitra', 'chithra', 'mythili', 'janani',
  'keerti', 'keerthi', 'keerthana', 'dharshini', 'dharshni', 'darshini', 'aishwarya',
  'ishwarya', 'shreya', 'ananya', 'tanvi', 'aditi', 'radhika', 'preethi', 'preeti',
  'kalyani', 'padma', 'pushpa', 'savitha', 'savithri', 'renuka', 'renuga', 'suganya',
  'suganthi', 'kausalya', 'kowsalya', 'thenmozhi', 'tamilselvi', 'kalaiselvi', 'selvi',
  'vasuki', 'parvathi', 'parvathy', 'hemavathi', 'hema', 'saradha', 'sarada', 'lavanya',
  'sowmya', 'soumya', 'sowmiya', 'karthika', 'nisha', 'asha', 'usha', 'neha', 'ria', 'riya',
  'diya', 'maya', 'poongodi', 'poonguzhali', 'malathi', 'vimala', 'kamala', 'sharmila',
  'pramila', 'nirmala', 'hemalatha', 'madhavi', 'bharathi', 'bharathy', 'abhirami', 'abirami',
  'annapoorna', 'annapoorani', 'bhuvaneswari', 'bhuvaneshwari', 'rajeshwari', 'rajeswari',
  'maheshwari', 'parameswari', 'vigneshwari', 'yogeshwari', 'krithika', 'kritika', 'kirthika',
  'kiruthika', 'vaishnavi', 'vaishali', 'monica', 'monika', 'jenifer', 'jennifer', 'mary',
  'nancy', 'sherin', 'fathima', 'fatima', 'ayesha', 'aisha', 'zoya', 'hina', 'santhiya',
  'sandhya', 'nivetha', 'nivethitha', 'niveditha', 'princy', 'jansi', 'jhansi', 'sudha',
  'menaka', 'amudha', 'amutha', 'ponni', 'saraswathi', 'saraswati', 'gomathi', 'komathi',
  'padmavathi', 'kalavathi', 'subhashini', 'varshini', 'harshini', 'ashwini', 'ashwiny',
  'pavani', 'manjula', 'kokila', 'valli', 'senthamarai', 'thamarai', 'anusha', 'anuradha',
  'aparna', 'arthi', 'aarthi', 'arthy', 'bhavana', 'deepthi', 'deepti', 'elakkiya',
  'ilakkiya', 'eswari', 'ganga', 'ishita', 'ishitha', 'jothi', 'jyothi', 'kayal',
  'kayalvizhi', 'kaveri', 'kaviya', 'kavya', 'komala', 'madhumitha', 'mathumitha', 'madhuri',
  'manimegalai', 'mounika', 'namratha', 'pallavi', 'prabha', 'pragathi', 'priyanka',
  'punitha', 'rachel', 'rajalakshmi', 'rajam', 'ramalakshmi', 'ranjitha', 'rasika', 'roshni',
  'roshini', 'ruba', 'rupa', 'sabitha', 'sahana', 'sajitha', 'seethalakshmi', 'shabnam',
  'shakila', 'shalini', 'shanmugi', 'shanthini', 'shobana', 'sindhu', 'sindhuja', 'sivagami',
  'sivakami', 'subbulakshmi', 'subhalakshmi', 'suji', 'sumithra', 'sunitha', 'sunita',
  'supriya', 'sushma', 'swetha', 'tamizharasi', 'tharani', 'thulasi', 'tulasi', 'umadevi',
  'vanitha', 'varalakshmi', 'vasanthalakshmi', 'viji', 'vijila', 'vinitha', 'vinothini',
  'yamini', 'yasmin', 'yashoda', 'yogalakshmi', 'ramadevi', 'kathyayani',
]);

const MALE_FIRST_NAMES = new Set([
  'gowtham', 'gautam', 'gautham', 'ravikumar', 'ganesh', 'balaji', 'vigneshkumar', 'vignesh',
  'seshadri', 'dinesh', 'rajesh', 'praveen', 'santhosh', 'santosh', 'suresh', 'ramesh',
  'karthik', 'karthick', 'arun', 'senthil', 'manoj', 'dhanasekar', 'naveenkumar', 'naveen',
  'harish', 'rohit', 'rahul', 'vijay', 'ajay', 'sanjay', 'deepak', 'ashok', 'ravi', 'rakesh',
  'nitin', 'amit', 'sumit', 'ankit', 'nikhil', 'vishal', 'vikram', 'anand', 'arvind',
  'prasad', 'murugan', 'saravanan', 'prabhu', 'prabu', 'madhan', 'mani', 'shankar', 'sankar',
  'baskar', 'bhaskar', 'elango', 'kumaran', 'thirumal', 'pandian', 'muthu', 'sathish',
  'satish', 'girish', 'manish', 'yogesh', 'kannan', 'balamurugan', 'parthiban', 'yuvaraj',
  'jagadish', 'sivakumar', 'ramkumar', 'ashwin', 'varun', 'gopal', 'krishnan', 'narayanan',
  'subramanian', 'venkatesh', 'srinivasan', 'mahesh', 'mukesh', 'naresh', 'mohammed',
  'muhammad', 'abdul', 'imran', 'irfan', 'salman', 'ahmed', 'john', 'joseph', 'david',
  'peter', 'paul', 'stephen', 'thomas', 'george', 'michael', 'daniel', 'vinoth', 'vinod',
  'prakash', 'mohan', 'rajan', 'raja', 'sekar', 'shekhar', 'shekar', 'manikandan', 'selvam',
  'selvakumar', 'senthilkumar', 'ramachandran', 'natarajan', 'sundaram', 'bala', 'hari',
  'harishankar', 'jayakumar', 'jagan', 'jegan', 'kalyan', 'kishore', 'kunal', 'lokesh',
  'madan', 'marimuthu', 'naren', 'narendra', 'pankaj', 'parag', 'pradeep', 'pradip', 'pranav',
  'prem', 'puneet', 'raghav', 'raghu', 'raj', 'rajkumar', 'ram', 'raman', 'ramu',
  'rohan', 'sachin', 'sagar', 'sai', 'sameer', 'sandeep', 'sanjeev', 'sarath',
  'sathishkumar', 'shiva', 'siva', 'sidharth', 'siddharth', 'sohail', 'sridhar', 'srikanth',
  'sriram', 'subbu', 'sudhakar', 'sudhir', 'sunil', 'surya', 'tarun', 'uday', 'umesh',
  'venkat', 'venkatesan', 'vicky', 'vikas', 'vimal', 'vivek', 'yash', 'yogeshkumar',
  'aravind', 'aravindh', 'bharath', 'chetan', 'chandu', 'dev', 'dharmesh', 'gokul',
  'gopalan', 'govind', 'govindaraj', 'harishkumar', 'karthikeyan', 'loganathan',
  'mahendran', 'murali', 'nagaraj', 'nagarajan', 'palani', 'palanisamy', 'perumal',
  'ponraj', 'raghavan', 'rajagopal', 'rajasekar', 'rajendran', 'ramalingam', 'ranganathan',
  'sakthivel', 'sam', 'santhoshkumar', 'sasi', 'sasikumar', 'shanmugam', 'sivaprakash',
  'somasundaram', 'soundar', 'subash', 'subramani', 'sugumar', 'tamil',
  'thangavel', 'thirumalai', 'velmurugan', 'venkatraman', 'vetrivel', 'vijayakumar',
  'vijayan', 'vigneshwaran',
]);

const FEMALE_SUFFIXES = [
  'rani', 'mathi', 'lakshmi', 'priya', 'devi', 'mozhi', 'selvi', 'valli', 'latha',
  'eswari', 'eshwari', 'vathi', 'kavitha', 'dharshini', 'darshini', 'varshini',
  'harshini', 'anjali', 'rekha', 'mala', 'vizhi', 'kodi', 'kuzhali', 'natchiyar',
  'nayaki', 'padmini',
];

const MALE_SUFFIXES = [
  'kumar', 'raj', 'nathan', 'balaji', 'mohan', 'prakash', 'appan', 'sundaram',
  'eshwar', 'ganesh', 'dinesh', 'rajesh', 'ramesh', 'suresh', 'vignesh', 'mahesh',
  'mukesh', 'naresh', 'krishnan', 'narayanan', 'subramanian', 'venkatesh', 'srinivasan',
  'pandian', 'murugan', 'saravanan', 'shankar', 'baskar', 'bhaskar', 'kumaran', 'sankar',
  'rajan', 'sekar', 'shekhar', 'shekar', 'manikandan', 'balamurugan', 'parthiban',
  'selvam', 'lingam', 'vel', 'samy', 'swamy',
];

function classifySingleSegment(segment: string): ParentSalutation | null {
  const clean = segment.trim();
  if (!clean) return null;

  // Check explicit honorifics before stripping
  if (/^(?:mrs|ms|miss|smt)\.?\s+/i.test(clean)) return 'Mam';
  if (/^(?:mr|shri|sri|thiru)\.?\s+/i.test(clean)) return 'Sir';

  const stripped = clean
    .replace(/^(?:mr|mrs|ms|miss|dr|prof|er|smt|shri|sri|thiru)\.?\s+/i, '')
    .replace(/[^a-zA-Z\s.]/g, ' ')
    .trim();

  // First meaningful token (>= 3 letters, skipping initials like "A." or "S")
  const tokens = stripped
    .split(/[\s.]+/)
    .map((t) => t.toLowerCase())
    .filter((t) => t.length >= 3);

  const first = tokens[0];
  if (!first) return null;

  if (FEMALE_FIRST_NAMES.has(first)) return 'Mam';
  if (MALE_FIRST_NAMES.has(first)) return 'Sir';

  if (FEMALE_SUFFIXES.some((sfx) => first.length > sfx.length && first.endsWith(sfx))) {
    return 'Mam';
  }
  if (MALE_SUFFIXES.some((sfx) => first.length > sfx.length && first.endsWith(sfx))) {
    return 'Sir';
  }

  return null;
}

/**
 * Infers polite salutation ('Sir' | 'Mam' | 'Sir/Mam') from parent_name
 * so no WhatsApp message ever prints a parent's raw name.
 * Strips UPI IDs (e.g. "(ravidpe@okicici)"), slashes, honorifics, and initials.
 */
export function getParentSalutation(parentName: string | null | undefined): ParentSalutation {
  const raw = String(parentName ?? '').trim();
  if (!raw) return 'Sir/Mam';

  // Strip parenthetical/bracketed content (e.g. UPI IDs like "(ravidpe@okicici)") and standalone UPI handles
  const withoutNotes = raw
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\S+@\S+/g, ' ')
    .trim();

  if (!withoutNotes) return 'Sir/Mam';

  // Handle slash-separated values (e.g. "Ravi / Priya", "Mr/Mrs", "Name/UPI")
  if (withoutNotes.includes('/')) {
    const parts = withoutNotes
      .split('/')
      .map((p) => classifySingleSegment(p))
      .filter((r): r is ParentSalutation => r !== null);
    if (parts.length === 0) return 'Sir/Mam';
    const unique = new Set(parts);
    return unique.size === 1 ? parts[0] : 'Sir/Mam';
  }

  return classifySingleSegment(withoutNotes) ?? 'Sir/Mam';
}
