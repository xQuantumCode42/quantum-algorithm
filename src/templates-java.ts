import type { TemplateId } from "./templates-python";

export const javaTemplates: Record<TemplateId, string> = {
  "dsu": `
class DSU {
    final int[] parent, size;
    DSU(int n) {
        parent = new int[n];
        size = new int[n];
        for (int i = 0; i < n; i++) {
            parent[i] = i;
            size[i] = 1;
        }
    }

    int find(int x) {
        while (x != parent[x]) {
            parent[x] = parent[parent[x]];
            x = parent[x];
        }
        return x;
    }

    boolean unite(int a, int b) {
        a = find(a);
        b = find(b);
        if (a == b) return false;
        if (size[a] < size[b]) {
            int t = a; a = b; b = t;
        }
        parent[b] = a;
        size[a] += size[b];
        return true;
    }
}
`,

  "bit": `
class Fenwick {
    final long[] tree;
    Fenwick(int n) { tree = new long[n + 1]; }

    void add(int i, long value) {
        if (i < 0 || i >= tree.length - 1) throw new IndexOutOfBoundsException();
        for (++i; i < tree.length; i += i & -i) tree[i] += value;
    }

    long prefix(int r) {
        long total = 0;
        for (; r > 0; r -= r & -r) total += tree[r];
        return total;
    }

    long range(int l, int r) { return prefix(r) - prefix(l); }
}
`,

  "segment": `
class SegmentTree {
    final int n;
    final long[] tree;
    SegmentTree(int n) {
        this.n = n;
        tree = new long[2*n];
    }

    void set(int i, long value) {
        tree[i += n] = value;
        for (i /= 2; i > 0; i /= 2)
            tree[i] = tree[2*i] + tree[2*i+1];
    }

    long sum(int l, int r) {
        long answer = 0;
        for (l += n, r += n; l < r; l /= 2, r /= 2) {
            if ((l & 1) != 0) answer += tree[l++];
            if ((r & 1) != 0) answer += tree[--r];
        }
        return answer;
    }
}
`,

  "trie": `
class Trie {
    static class Node {
        Node[] next = new Node[26];
        boolean word;
    }
    final Node root = new Node();

    void insert(String s) {
        Node p = root;
        for (char c : s.toCharArray()) {
            int i = c - 'a';
            if (p.next[i] == null) p.next[i] = new Node();
            p = p.next[i];
        }
        p.word = true;
    }

    boolean contains(String s, boolean prefix) {
        Node p = root;
        for (char c : s.toCharArray()) {
            p = p.next[c - 'a'];
            if (p == null) return false;
        }
        return prefix || p.word;
    }

    boolean contains(String s) { return contains(s, false); }
}
`,

  "xor-trie": `
class XorTrie {
    static class Node { Node[] next = new Node[2]; }
    final Node root = new Node();

    void insert(int x) {
        Node p = root;
        for (int i = 31; i >= 0; --i) {
            int b = (x >>> i) & 1;
            if (p.next[b] == null) p.next[b] = new Node();
            p = p.next[b];
        }
    }

    long maxXor(int x) {
        Node p = root;
        long ans = 0;
        for (int i = 31; i >= 0; --i) {
            int b = (x >>> i) & 1;
            if (p.next[b ^ 1] != null) {
                ans |= 1L << i;
                b ^= 1;
            }
            p = p.next[b];
        }
        return ans;
    }
}
`,

  "sieve": `
import java.util.Arrays;

class Primes {
    static boolean[] sieve(int n) {
        boolean[] prime = new boolean[n+1];
        if (n >= 2) Arrays.fill(prime, 2, n+1, true);
        for (int p = 2; p <= n/p; p++) {
            if (!prime[p]) continue;
            for (long x = (long)p*p; x <= n; x += p)
                prime[(int)x] = false;
        }
        return prime;
    }
}
`,

  "treap": `
import java.util.Random;

class Treap {
    static class Node {
        int key, priority;
        Node left, right;
        Node(int key, int priority) {
            this.key = key;
            this.priority = priority;
        }
    }
    Node root;
    final Random rng = new Random();

    // Split into keys < key and keys >= key.
    Node[] split(Node p, int key) {
        if (p == null) return new Node[2];
        if (p.key < key) {
            Node[] parts = split(p.right, key);
            p.right = parts[0];
            return new Node[]{p, parts[1]};
        }
        Node[] parts = split(p.left, key);
        p.left = parts[1];
        return new Node[]{parts[0], p};
    }

    Node merge(Node a, Node b) {
        if (a == null) return b;
        if (b == null) return a;
        if (a.priority > b.priority) {
            a.right = merge(a.right, b);
            return a;
        }
        b.left = merge(a, b.left);
        return b;
    }

    boolean contains(int key) {
        Node p = root;
        while (p != null && p.key != key)
            p = key < p.key ? p.left : p.right;
        return p != null;
    }

    void insert(int key) {
        if (contains(key)) return;
        Node[] parts = split(root, key);
        Node node = new Node(key, rng.nextInt());
        root = merge(merge(parts[0], node), parts[1]);
    }
}
`,

  "dijkstra": `
import java.util.*;

class Dijkstra {
    record Edge(int to, long weight) {}
    record Entry(long dist, int node) {}

    static long[] dijkstra(List<List<Edge>> g, int source) {
        long[] dist = new long[g.size()];
        Arrays.fill(dist, Long.MAX_VALUE);
        PriorityQueue<Entry> heap = new PriorityQueue<>(
            Comparator.comparingLong(Entry::dist));
        dist[source] = 0;
        heap.add(new Entry(0, source));
        while (!heap.isEmpty()) {
            Entry cur = heap.remove();
            int u = cur.node();
            if (cur.dist() != dist[u]) continue;
            for (Edge edge : g.get(u)) {
                int v = edge.to();
                long w = edge.weight();
                if (w <= Long.MAX_VALUE - dist[u] && dist[u]+w < dist[v]) {
                    dist[v] = dist[u]+w;
                    heap.add(new Entry(dist[v], v));
                }
            }
        }
        return dist;
    }
}
`,

  "kmp": `
import java.util.*;

class KMP {
    static List<Integer> kmp(String text, String pattern) {
        List<Integer> hits = new ArrayList<>();
        int m = pattern.length();
        if (m == 0) return hits;
        int[] pi = new int[m];
        for (int i = 1, j = 0; i < m; i++) {
            while (j > 0 && pattern.charAt(i) != pattern.charAt(j))
                j = pi[j-1];
            if (pattern.charAt(i) == pattern.charAt(j)) j++;
            pi[i] = j;
        }
        for (int i = 0, j = 0; i < text.length(); i++) {
            while (j > 0 && text.charAt(i) != pattern.charAt(j))
                j = pi[j-1];
            if (text.charAt(i) == pattern.charAt(j)) j++;
            if (j == m) {
                hits.add(i + 1 - m);
                j = pi[j-1];
            }
        }
        return hits;
    }
}
`,

  "modpow": `
class ModPow {
    static long modPow(long base, long exponent, int mod) {
        if (mod <= 0 || exponent < 0) throw new IllegalArgumentException();
        long result = 1 % mod;
        base = Math.floorMod(base, mod);
        while (exponent > 0) {
            if ((exponent & 1) != 0) result = result * base % mod;
            base = base * base % mod;
            exponent >>= 1;
        }
        return result;
    }
}
`,

  "bfs": `
import java.util.*;

class BFS {
    static int[] bfs(int[][] g, int source) {
        int[] dist = new int[g.length];
        Arrays.fill(dist, -1);
        Queue<Integer> queue = new ArrayDeque<>();
        dist[source] = 0;
        queue.add(source);
        while (!queue.isEmpty()) {
            int u = queue.remove();
            for (int v : g[u]) {
                if (dist[v] != -1) continue;
                dist[v] = dist[u] + 1;
                queue.add(v);
            }
        }
        return dist;
    }
}
`,

  "topo": `
import java.util.*;

class TopologicalSort {
    static List<Integer> topo(int[][] g) {
        int[] degree = new int[g.length];
        for (int[] row : g) for (int v : row) degree[v]++;
        Queue<Integer> q = new ArrayDeque<>();
        for (int i = 0; i < g.length; i++)
            if (degree[i] == 0) q.add(i);
        List<Integer> order = new ArrayList<>();
        while (!q.isEmpty()) {
            int u = q.remove();
            order.add(u);
            for (int v : g[u]) if (--degree[v] == 0) q.add(v);
        }
        return order; // A shorter order indicates a cycle.
    }
}
`,

  "floyd": `
class FloydWarshall {
    static final long INF = 1L << 60;

    static void floyd(long[][] d) {
        int n = d.length;
        for (int k = 0; k < n; k++) {
            for (int i = 0; i < n; i++) {
                if (d[i][k] == INF) continue;
                for (int j = 0; j < n; j++) {
                    if (d[k][j] != INF)
                        d[i][j] = Math.min(d[i][j], d[i][k] + d[k][j]);
                }
            }
        }
    }
}
`,

  "gcd": `
class Gcd {
    static long gcd(long a, long b) {
        while (b != 0) {
            long r = a % b;
            a = b;
            b = r;
        }
        return Math.abs(a);
    }
}
`,

  "spf": `
class SmallestPrimeFactor {
    static int[] smallestFactor(int n) {
        int[] spf = new int[n + 1];
        for (int p = 2; p <= n; p++) {
            if (spf[p] != 0) continue;
            spf[p] = p;
            for (long x = (long)p * p; x <= n; x += p)
                if (spf[(int)x] == 0) spf[(int)x] = p;
        }
        return spf;
    }
}
`,

  "z": `
class ZAlgorithm {
    static int[] zFunction(String s) {
        int n = s.length();
        int[] z = new int[n];
        for (int i = 1, l = 0, r = 0; i < n; i++) {
            if (i < r) z[i] = Math.min(r-i, z[i-l]);
            while (i+z[i] < n && s.charAt(z[i]) == s.charAt(i+z[i]))
                z[i]++;
            if (i+z[i] > r) {
                l = i;
                r = i + z[i];
            }
        }
        return z;
    }
}
`,

  "lis": `
import java.util.Arrays;

class LIS {
    static int lis(int[] a) {
        int[] tails = new int[a.length];
        int size = 0;
        for (int x : a) {
            int i = Arrays.binarySearch(tails, 0, size, x);
            if (i < 0) i = -i - 1;
            tails[i] = x;
            if (i == size) size++;
        }
        return size;
    }
}
`,

  "knapsack": `
class Knapsack {
    // Each item is {weight, value}.
    static long knapsack(int capacity, int[][] items) {
        long[] dp = new long[capacity + 1];
        for (int[] item : items) {
            for (int c = capacity; c >= item[0]; c--)
                dp[c] = Math.max(dp[c], dp[c - item[0]] + item[1]);
        }
        return dp[capacity];
    }
}
`,

  "prefix": `
class Prefix2D {
    final long[][] sum;
    Prefix2D(int[][] a) {
        int n = a.length, m = n == 0 ? 0 : a[0].length;
        sum = new long[n+1][m+1];
        for (int i = 1; i <= n; i++)
            for (int j = 1; j <= m; j++)
                sum[i][j] = a[i-1][j-1] + sum[i-1][j]
                           + sum[i][j-1] - sum[i-1][j-1];
    }

    long query(int r1, int c1, int r2, int c2) {
        return sum[r2][c2] - sum[r1][c2] - sum[r2][c1] + sum[r1][c1];
    }
}
`,

  "compress": `
import java.util.*;

class Compression {
    static int[] compress(int[] a) {
        int[] sorted = Arrays.stream(a).distinct().sorted().toArray();
        int[] rank = new int[a.length];
        for (int i = 0; i < a.length; i++)
            rank[i] = Arrays.binarySearch(sorted, a[i]);
        return rank;
    }
}
`,

  "hull": `
import java.util.*;

class ConvexHull {
    record Point(long x, long y) {}

    static long cross(Point a, Point b, Point c) {
        return (b.x-a.x)*(c.y-a.y) - (b.y-a.y)*(c.x-a.x);
    }

    static void push(List<Point> h, Point p) {
        while (h.size() >= 2) {
            int n = h.size();
            if (cross(h.get(n-2), h.get(n-1), p) > 0) break;
            h.remove(n-1);
        }
        h.add(p);
    }

    static List<Point> hull(List<Point> input) {
        var points = new ArrayList<>(new HashSet<>(input));
        points.sort(Comparator.comparingLong(Point::x).thenComparingLong(Point::y));
        if (points.size() < 2) return points;
        var lower = new ArrayList<Point>();
        var upper = new ArrayList<Point>();
        for (Point p : points) push(lower, p);
        Collections.reverse(points);
        for (Point p : points) push(upper, p);
        lower.remove(lower.size()-1);
        upper.remove(upper.size()-1);
        lower.addAll(upper);
        return lower;
    }
}
`,

  "submask": `
import java.util.*;

class Submasks {
    static List<Integer> submasks(int mask) {
        List<Integer> result = new ArrayList<>();
        for (int sub = mask; ; sub = (sub - 1) & mask) {
            result.add(sub);
            if (sub == 0) return result;
        }
    }
}
`,

  "rollback": `
import java.util.*;

class RollbackDSU {
    record Change(int child, int root, int oldSize) {}
    final int[] parent, size;
    final Deque<Change> history = new ArrayDeque<>();

    RollbackDSU(int n) {
        parent = new int[n];
        size = new int[n];
        for (int i = 0; i < n; i++) {
            parent[i] = i;
            size[i] = 1;
        }
    }

    int find(int x) {
        while (parent[x] != x) x = parent[x];
        return x;
    }

    int snapshot() { return history.size(); }

    void unite(int a, int b) {
        a = find(a); b = find(b);
        if (a == b) return;
        if (size[a] < size[b]) { int t = a; a = b; b = t; }
        history.push(new Change(b, a, size[a]));
        parent[b] = a;
        size[a] += size[b];
    }

    void rollback(int snap) {
        while (history.size() > snap) {
            Change c = history.pop();
            parent[c.child] = c.child;
            size[c.root] = c.oldSize;
        }
    }
}
`,

  "sparse": `
class SparseMin {
    final int[][] table;
    SparseMin(int[] values) {
        int n = values.length;
        table = new int[32 - Integer.numberOfLeadingZeros(n)][];
        if (n == 0) return;
        table[0] = values.clone();
        for (int k = 1; k < table.length; k++) {
            int half = 1 << (k - 1);
            table[k] = new int[n - 2*half + 1];
            for (int i = 0; i < table[k].length; i++)
                table[k][i] = Math.min(table[k-1][i], table[k-1][i+half]);
        }
    }

    int query(int l, int r) {
        int k = 31 - Integer.numberOfLeadingZeros(r - l);
        return Math.min(table[k][l], table[k][r - (1 << k)]);
    }
}
`,

  "manacher": `
class Manacher {
    static int[] oddPalindromes(String s) {
        int n = s.length();
        int[] radius = new int[n];
        for (int i = 0, l = 0, r = -1; i < n; i++) {
            int k = i > r ? 1 : Math.min(radius[l+r-i], r-i+1);
            while (i >= k && i+k < n && s.charAt(i-k) == s.charAt(i+k)) k++;
            radius[i] = k;
            if (i+k-1 > r) {
                l = i-k+1;
                r = i+k-1;
            }
        }
        return radius;
    }
}
`,

  "kruskal": `
import java.util.*;

class Kruskal {
    record Edge(long weight, int u, int v) {}
    record Result(long cost, int components) {}

    static Result kruskal(int n, List<Edge> edges) {
        int[] parent = new int[n], size = new int[n];
        for (int i = 0; i < n; i++) { parent[i] = i; size[i] = 1; }
        var sorted = new ArrayList<>(edges);
        sorted.sort(Comparator.comparingLong(Edge::weight));
        long cost = 0;
        int components = n;
        for (Edge e : sorted) {
            int a = find(parent, e.u), b = find(parent, e.v);
            if (a == b) continue;
            if (size[a] < size[b]) { int t = a; a = b; b = t; }
            parent[b] = a;
            size[a] += size[b];
            cost += e.weight;
            components--;
        }
        return new Result(cost, components);
    }

    static int find(int[] parent, int x) {
        while (x != parent[x]) x = parent[x] = parent[parent[x]];
        return x;
    }
}
`,

  "inverse": `
class ModularInverse {
    static Integer inverse(long a, int mod) {
        if (mod <= 1) return null;
        long b = mod, x = 1, y = 0;
        a = Math.floorMod(a, mod);
        while (b != 0) {
            long q = a / b, r = a % b, next = x - q*y;
            a = b; b = r;
            x = y; y = next;
        }
        return a == 1 ? Math.floorMod(x, mod) : null;
    }
}
`,

  "monotonic": `
import java.util.*;

class MonotonicStack {
    static int[] nextGreater(int[] a) {
        int[] answer = new int[a.length];
        Arrays.fill(answer, -1);
        Deque<Integer> stack = new ArrayDeque<>();
        for (int i = 0; i < a.length; i++) {
            while (!stack.isEmpty() && a[stack.peek()] < a[i])
                answer[stack.pop()] = i;
            stack.push(i);
        }
        return answer;
    }
}
`,

  "pbds-ordered-set": `
import java.util.*;

// ArrayList: rank O(log n), kth O(1), insert/erase O(n).
class OrderedSet {
    private final List<Integer> a = new ArrayList<>();

    int orderOfKey(int x) {
        int i = Collections.binarySearch(a, x);
        return i < 0 ? -i-1 : i;
    }

    void insert(int x) {
        int i = orderOfKey(x);
        if (i == a.size() || a.get(i) != x) a.add(i, x);
    }

    boolean erase(int x) {
        return a.remove(Integer.valueOf(x));
    }

    Integer findByOrder(int k) {
        return 0 <= k && k < a.size() ? a.get(k) : null;
    }
}
`,

  "pbds-ordered-multiset": `
import java.util.*;

// ArrayList: rank O(log n), insert/erase O(n).
class OrderedMultiset {
    private final List<Integer> a = new ArrayList<>();

    private int bound(int x, boolean upper) {
        int l = 0, r = a.size();
        while (l < r) {
            int mid = (l+r) >>> 1;
            int v = a.get(mid);
            if (v < x || (upper && v == x)) l = mid + 1;
            else r = mid;
        }
        return l;
    }

    void insert(int x) { a.add(bound(x, true), x); }
    int countLess(int x) { return bound(x, false); }
    int countEqual(int x) { return bound(x, true) - countLess(x); }

    boolean eraseOne(int x) {
        int i = countLess(x);
        if (i == a.size() || a.get(i) != x) return false;
        a.remove(i);
        return true;
    }

    Integer findByOrder(int k) {
        return 0 <= k && k < a.size() ? a.get(k) : null;
    }
}
`,

  "pbds-hash": `
import java.util.HashMap;

class Frequency {
    static int frequencyExample() {
        var freq = new HashMap<Integer, Integer>();
        for (int x : new int[]{3, 4, 3})
            freq.merge(x, 1, Integer::sum);
        return freq.getOrDefault(3, 0);
    }
}
`,

  "merge-sort": `
class MergeSort {
    static long mergeSort(int[] a) {
        return sort(a, new int[a.length], 0, a.length);
    }

    static long sort(int[] a, int[] temp, int l, int r) {
        if (r - l < 2) return 0;
        int m = (l + r) >>> 1;
        long count = sort(a, temp, l, m) + sort(a, temp, m, r);
        int i = l, j = m;
        for (int k = l; k < r; k++) {
            if (j == r || (i < m && a[i] <= a[j])) {
                temp[k] = a[i++];
            } else {
                temp[k] = a[j++];
                count += m-i;
            }
        }
        System.arraycopy(temp, l, a, l, r-l);
        return count;
    }
}
`,

  "heap-comparator": `
import java.util.*;

class JobQueue {
    record Job(int priority, int arrival) {}

    static PriorityQueue<Job> create() {
        return new PriorityQueue<>(Comparator
            .comparingInt(Job::priority).reversed()
            .thenComparingInt(Job::arrival));
    }

    public static void main(String[] args) {
        var jobs = create();
        jobs.add(new Job(3, 5));
        jobs.add(new Job(5, 8));
        jobs.add(new Job(5, 2));
        while (!jobs.isEmpty()) System.out.println(jobs.remove());
    }
}
`,

  "flat-edges": `
import java.util.*;

class FlatGraph {
    record Edge(int to, int next, long weight) {}
    final int[] head;
    final List<Edge> edges = new ArrayList<>();

    FlatGraph(int n) {
        head = new int[n];
        Arrays.fill(head, -1);
    }

    void add(int from, int to, long weight) {
        edges.add(new Edge(to, head[from], weight));
        head[from] = edges.size() - 1;
    }

    void add(int from, int to) { add(from, to, 1); }

    void visit(int u) {
        for (int i = head[u]; i != -1; i = edges.get(i).next) {
            Edge e = edges.get(i);
            System.out.println(e.to + " " + e.weight);
        }
    }
}
`,

  "kosaraju": `
import java.util.*;

class Kosaraju {
    static int[] kosaraju(int[][] g) {
        int n = g.length;
        var rev = new ArrayList<List<Integer>>();
        for (int i = 0; i < n; i++) rev.add(new ArrayList<>());
        for (int i = 0; i < n; i++)
            for (int v : g[i]) rev.get(v).add(i);

        boolean[] seen = new boolean[n];
        int[] next = new int[n], comp = new int[n];
        List<Integer> order = new ArrayList<>();
        Deque<Integer> stack = new ArrayDeque<>();
        for (int root = 0; root < n; root++) {
            if (seen[root]) continue;
            seen[root] = true;
            stack.push(root);
            while (!stack.isEmpty()) {
                int u = stack.peek();
                if (next[u] == g[u].length) {
                    order.add(stack.pop());
                    continue;
                }
                int v = g[u][next[u]++];
                if (!seen[v]) {
                    seen[v] = true;
                    stack.push(v);
                }
            }
        }
        Collections.reverse(order);
        Arrays.fill(comp, -1);
        int id = 0;
        for (int u : order) {
            if (comp[u] != -1) continue;
            stack.push(u);
            comp[u] = id;
            while (!stack.isEmpty()) {
                for (int v : rev.get(stack.pop())) {
                    if (comp[v] != -1) continue;
                    comp[v] = id;
                    stack.push(v);
                }
            }
            id++;
        }
        return comp;
    }
}
`,

  "tarjan-2sat": `
import java.util.*;

class TwoSat {
    final List<List<Integer>> g = new ArrayList<>();
    int[] enter, low, comp;
    int clock, count;
    final Deque<Integer> stack = new ArrayDeque<>();

    TwoSat(int n) {
        for (int i = 0; i < 2*n; i++) g.add(new ArrayList<>());
    }

    // 2*i means x_i, 2*i+1 means NOT x_i.
    void clause(int a, int b) {
        g.get(a ^ 1).add(b);
        g.get(b ^ 1).add(a);
    }

    void dfs(int u) {
        enter[u] = low[u] = clock++;
        stack.push(u);
        for (int v : g.get(u)) {
            if (enter[v] == -1) {
                dfs(v);
                low[u] = Math.min(low[u], low[v]);
            } else if (comp[v] == -1) {
                low[u] = Math.min(low[u], enter[v]);
            }
        }
        if (low[u] == enter[u]) {
            int v;
            do {
                v = stack.pop();
                comp[v] = count;
            } while (v != u);
            count++;
        }
    }

    boolean[] solve() {
        int n = g.size();
        enter = new int[n]; low = new int[n]; comp = new int[n];
        Arrays.fill(enter, -1);
        Arrays.fill(comp, -1);
        clock = count = 0;
        for (int u = 0; u < n; u++) if (enter[u] < 0) dfs(u);
        boolean[] ans = new boolean[n/2];
        for (int i = 0; i < n; i += 2) {
            if (comp[i] == comp[i+1]) return null;
            ans[i/2] = comp[i] < comp[i+1];
        }
        return ans;
    }
}
`,

  "spfa": `
import java.util.*;

class SPFA {
    record Edge(int to, int weight) {}

    // Returns null for a reachable negative cycle.
    static long[] spfa(List<List<Edge>> graph, int source) {
        int n = graph.size();
        long[] d = new long[n];
        Arrays.fill(d, Long.MAX_VALUE);
        int[] steps = new int[n];
        boolean[] queued = new boolean[n];
        Queue<Integer> queue = new ArrayDeque<>();
        queue.add(source);
        queued[source] = true;
        d[source] = 0;
        while (!queue.isEmpty()) {
            int u = queue.remove();
            queued[u] = false;
            for (Edge e : graph.get(u)) {
                int v = e.to;
                if (d[u] + e.weight >= d[v]) continue;
                d[v] = d[u] + e.weight;
                steps[v] = steps[u] + 1;
                if (steps[v] >= n) return null;
                if (!queued[v]) {
                    queue.add(v);
                    queued[v] = true;
                }
            }
        }
        return d;
    }
}
`,

  "dfs-relax": `
import java.util.*;

class NegativeCycle {
    record Edge(int to, int weight) {}
    final List<List<Edge>> edges;
    final long[] dist;
    final boolean[] active;

    NegativeCycle(List<List<Edge>> g) {
        edges = g;
        dist = new long[g.size()];
        active = new boolean[g.size()];
    }

    boolean relax(int u) {
        active[u] = true;
        for (Edge e : edges.get(u)) {
            int v = e.to;
            if (dist[u] + e.weight < dist[v]) {
                if (active[v]) return true;
                dist[v] = dist[u] + e.weight;
                if (relax(v)) return true;
            }
        }
        active[u] = false;
        return false;
    }

    boolean hasNegativeCycle() {
        Arrays.fill(dist, 0);
        Arrays.fill(active, false);
        for (int u = 0; u < edges.size(); u++)
            if (relax(u)) return true;
        return false;
    }
}
`,

  "rolling-hash": `
class RollingHash {
    static final long BASE = 911382323L;
    static final int[] MOD = {1000000007, 1000000009};
    final long[][] h, powers;

    RollingHash(String s) {
        h = new long[2][s.length()+1];
        powers = new long[2][s.length()+1];
        for (int j = 0; j < 2; j++) {
            powers[j][0] = 1;
            for (int i = 0; i < s.length(); i++) {
                h[j][i+1] = (h[j][i]*BASE + s.charAt(i) + 1) % MOD[j];
                powers[j][i+1] = powers[j][i]*BASE % MOD[j];
            }
        }
    }

    long[] range(int l, int r) {
        long[] result = new long[2];
        for (int j = 0; j < 2; j++) {
            long removed = h[j][l]*powers[j][r-l] % MOD[j];
            result[j] = (h[j][r] - removed + MOD[j]) % MOD[j];
        }
        return result;
    }
}
`,

  "integer-digits": `
class Digits {
    static int binaryDigits(long value) {
        return Math.max(1, 64 - Long.numberOfLeadingZeros(value));
    }

    static int decimalDigits(long value) {
        int count = 1;
        while (Long.compareUnsigned(value, 10) >= 0) {
            value = Long.divideUnsigned(value, 10);
            count++;
        }
        return count;
    }
}
`,

  "ext-gcd": `
class ExtendedGcd {
    static long[] bezout(long a, long b) {
        if (b == 0) return new long[]{Math.abs(a), a < 0 ? -1 : 1, 0};
        long[] r = bezout(b, a % b);
        return new long[]{r[0], r[2], r[1] - (a/b)*r[2]};
    }

    static long[] solveAxBy(long a, long b, long c) {
        long[] r = bezout(a, b);
        long g = r[0];
        if (g == 0) return c == 0 ? new long[]{0, 0} : null;
        if (c % g != 0) return null;
        return new long[]{r[1] * (c/g), r[2] * (c/g)};
    }
}
`,

  "matrix-power": `
class MatrixPower {
    static long[][] multiply(long[][] a, long[][] b, int mod) {
        long[][] c = new long[a.length][b[0].length];
        for (int i = 0; i < a.length; i++)
            for (int k = 0; k < b.length; k++)
                for (int j = 0; j < b[0].length; j++)
                    c[i][j] = (c[i][j] + a[i][k]*b[k][j]) % mod;
        return c;
    }

    // Use a square matrix with entries in [0, mod).
    static long[][] matrixPow(long[][] a, long exponent, int mod) {
        if (exponent < 0 || mod <= 0) throw new IllegalArgumentException();
        int n = a.length;
        long[][] ans = new long[n][n];
        for (int i = 0; i < n; i++) ans[i][i] = 1 % mod;
        while (exponent > 0) {
            if ((exponent & 1) == 1) ans = multiply(ans, a, mod);
            a = multiply(a, a, mod);
            exponent >>= 1;
        }
        return ans;
    }
}
`,

  "lucas": `
class Lucas {
    final int p;
    final long[] fact, invFact;

    Lucas(int prime) {
        p = prime;
        fact = new long[p];
        invFact = new long[p];
        fact[0] = 1;
        for (int i = 1; i < p; i++) fact[i] = fact[i-1]*i % p;
        invFact[p-1] = power(fact[p-1], p-2);
        for (int i = p-1; i > 0; i--) invFact[i-1] = invFact[i]*i % p;
    }

    long power(long base, int e) {
        long value = 1;
        while (e > 0) {
            if ((e & 1) == 1) value = value*base % p;
            base = base*base % p;
            e >>= 1;
        }
        return value;
    }

    long choose(long n, long k) {
        long ans = 1;
        while (k > 0) {
            int i = (int)(n % p), j = (int)(k % p);
            if (i < j) return 0;
            ans = ans*fact[i] % p*invFact[j] % p*invFact[i-j] % p;
            n /= p;
            k /= p;
        }
        return ans;
    }
}
`,

  "factorization": `
import java.util.*;

class TrialDivision {
    static List<long[]> factorize(long n) {
        if (n < 1) throw new IllegalArgumentException();
        List<long[]> factors = new ArrayList<>();
        for (long p = 2; p <= n/p; p++) {
            if (n % p != 0) continue;
            int count = 0;
            while (n % p == 0) {
                n /= p;
                count++;
            }
            factors.add(new long[]{p, count});
        }
        if (n > 1) factors.add(new long[]{n, 1});
        return factors;
    }
}
`,

  "lazy-segment": `
class LazySum {
    final int n;
    final long[] sum, pending;

    LazySum(int n) {
        this.n = n;
        sum = new long[4*n];
        pending = new long[4*n];
    }

    void apply(int p, int width, long d) {
        sum[p] += width*d;
        pending[p] += d;
    }

    long visit(int p, int l, int r, int a, int b, long d) {
        if (b <= l || r <= a) return 0;
        if (a <= l && r <= b) {
            apply(p, r-l, d);
            return sum[p];
        }
        int m = (l+r) >>> 1;
        apply(2*p, m-l, pending[p]);
        apply(2*p+1, r-m, pending[p]);
        pending[p] = 0;
        long result = visit(2*p, l, m, a, b, d)
                    + visit(2*p+1, m, r, a, b, d);
        sum[p] = sum[2*p] + sum[2*p+1];
        return result;
    }

    void add(int l, int r, long delta) {
        if (l < r) visit(1, 0, n, l, r, delta);
    }

    long query(int l, int r) {
        return l < r ? visit(1, 0, n, l, r, 0) : 0;
    }
}
`,

  "dynamic-segment": `
class DynamicSum {
    long sum;
    DynamicSum left, right;

    void add(long l, long r, long at, long delta) {
        if (at < l || at >= r) throw new IndexOutOfBoundsException();
        sum += delta;
        if (l + 1 == r) return;
        long mid = l + (r-l)/2;
        if (at < mid) {
            if (left == null) left = new DynamicSum();
            left.add(l, mid, at, delta);
        } else {
            if (right == null) right = new DynamicSum();
            right.add(mid, r, at, delta);
        }
    }

    long query(long l, long r, long a, long b) {
        if (b <= l || r <= a) return 0;
        if (a <= l && r <= b) return sum;
        long mid = l + (r-l)/2;
        return (left == null ? 0 : left.query(l, mid, a, b))
             + (right == null ? 0 : right.query(mid, r, a, b));
    }
}
`,

  "bipartite-matching": `
import java.util.*;

class Bipartite {
    static int[] matchRight(int[][] adj, int rights) {
        int[] owner = new int[rights], seen = new int[rights];
        Arrays.fill(owner, -1);
        Arrays.fill(seen, -1);
        for (int u = 0; u < adj.length; u++)
            augment(u, u, adj, owner, seen);
        return owner;
    }

    static boolean augment(int u, int stamp, int[][] adj, int[] owner, int[] seen) {
        for (int v : adj[u]) {
            if (seen[v] == stamp) continue;
            seen[v] = stamp;
            if (owner[v] == -1 || augment(owner[v], stamp, adj, owner, seen)) {
                owner[v] = u;
                return true;
            }
        }
        return false;
    }
}
`,

  "hungarian-cost": `
import java.util.Arrays;

class Hungarian {
    record Assignment(long cost, int[] columns) {}

    static Assignment assignMin(int[][] costs) {
        int n = costs.length, m = n == 0 ? 0 : costs[0].length;
        if (n > m) throw new IllegalArgumentException("n > m");
        long[] u = new long[n+1], v = new long[m+1];
        int[] owner = new int[m+1], prev = new int[m+1];
        for (int i = 1; i <= n; i++) {
            owner[0] = i;
            int j = 0;
            long[] dist = new long[m+1];
            Arrays.fill(dist, Long.MAX_VALUE);
            boolean[] used = new boolean[m+1];
            while (owner[j] != 0) {
                used[j] = true;
                int a = owner[j], k = 0;
                long step = Long.MAX_VALUE;
                for (int b = 1; b <= m; b++) {
                    if (used[b]) continue;
                    long reduced = costs[a-1][b-1] - u[a] - v[b];
                    if (reduced < dist[b]) {
                        dist[b] = reduced;
                        prev[b] = j;
                    }
                    if (dist[b] < step) {
                        step = dist[b];
                        k = b;
                    }
                }
                for (int b = 0; b <= m; b++) {
                    if (used[b]) {
                        u[owner[b]] += step;
                        v[b] -= step;
                    } else dist[b] -= step;
                }
                j = k;
            }
            while (j != 0) {
                owner[j] = owner[prev[j]];
                j = prev[j];
            }
        }
        int[] chosen = new int[n];
        for (int j = 1; j <= m; j++)
            if (owner[j] != 0) chosen[owner[j]-1] = j-1;
        return new Assignment(-v[0], chosen);
    }
}
`,

  "lca": `
import java.util.*;

class Lca {
    final int[][] up;
    final int[] depth;

    Lca(int[][] g, int root) {
        int n = g.length;
        up = new int[32-Integer.numberOfLeadingZeros(n)][n];
        depth = new int[n];
        Arrays.fill(depth, -1);
        depth[root] = 0;
        up[0][root] = root;
        Queue<Integer> q = new ArrayDeque<>();
        q.add(root);
        while (!q.isEmpty()) {
            int u = q.remove();
            for (int v : g[u]) {
                if (depth[v] >= 0) continue;
                depth[v] = depth[u]+1;
                up[0][v] = u;
                q.add(v);
            }
        }
        for (int k = 1; k < up.length; k++)
            for (int v = 0; v < n; v++)
                up[k][v] = up[k-1][up[k-1][v]];
    }

    int query(int a, int b) {
        if (depth[a] < depth[b]) return query(b, a);
        int diff = depth[a] - depth[b];
        for (int i = 0; i < up.length; i++)
            if (((diff >> i) & 1) != 0) a = up[i][a];
        if (a == b) return a;
        for (int i = up.length-1; i >= 0; i--) {
            if (up[i][a] == up[i][b]) continue;
            a = up[i][a]; b = up[i][b];
        }
        return up[0][a];
    }
}
`,

  "centroid": `
class CentroidTree {
    final int[][] g;
    final boolean[] removed;
    final int[] parent, size;

    CentroidTree(int[][] g) {
        this.g = g;
        int n = g.length;
        removed = new boolean[n];
        parent = new int[n];
        size = new int[n];
        if (n > 0) build(0, -1);
    }

    int measure(int u, int p) {
        size[u] = 1;
        for (int v : g[u])
            if (v != p && !removed[v]) size[u] += measure(v, u);
        return size[u];
    }

    int locate(int u, int p, int half) {
        for (int v : g[u])
            if (v != p && !removed[v] && size[v] > half)
                return locate(v, u, half);
        return u;
    }

    void build(int start, int prev) {
        int half = measure(start, -1) / 2;
        int c = locate(start, -1, half);
        removed[c] = true;
        parent[c] = prev;
        for (int v : g[c]) if (!removed[v]) build(v, c);
    }
}
`,

  "geometry-basic": `
class Geometry {
    record Point(long x, long y) {}

    static long cross(Point a, Point b, Point c) {
        return (b.x-a.x)*(c.y-a.y) - (b.y-a.y)*(c.x-a.x);
    }

    static boolean onSegment(Point a, Point b, Point p) {
        return cross(a, b, p) == 0
            && Math.min(a.x, b.x) <= p.x && p.x <= Math.max(a.x, b.x)
            && Math.min(a.y, b.y) <= p.y && p.y <= Math.max(a.y, b.y);
    }

    static boolean intersects(Point a, Point b, Point c, Point d) {
        int p = Long.signum(cross(a,b,c)), q = Long.signum(cross(a,b,d));
        int r = Long.signum(cross(c,d,a)), s = Long.signum(cross(c,d,b));
        return (p*q < 0 && r*s < 0) || onSegment(a,b,c) || onSegment(a,b,d)
            || onSegment(c,d,a) || onSegment(c,d,b);
    }
}
`,

  "circle-intersection": `
import java.util.List;

class CircleIntersection {
    record Point(double x, double y) {}
    record Circle(Point center, double r) {}

    static List<Point> intersections(Circle a, Circle b) {
        double eps = 1e-10;
        double x = b.center.x-a.center.x, y = b.center.y-a.center.y;
        double d = Math.hypot(x, y);
        if (d < eps || d > a.r+b.r+eps || d < Math.abs(a.r-b.r)-eps)
            return List.of();
        double along = (a.r*a.r - b.r*b.r + d*d)/(2*d);
        double h = Math.sqrt(Math.max(0, a.r*a.r-along*along));
        double px = a.center.x+x*along/d, py = a.center.y+y*along/d;
        if (h < eps) return List.of(new Point(px, py));
        return List.of(new Point(px-y*h/d, py+x*h/d),
                       new Point(px+y*h/d, py-x*h/d));
    }
}
`,

  "circumcenter": `
class Circumcenter {
    record Point(double x, double y) {}

    static Point circumcenter(Point a, Point b, Point c) {
        double bx = b.x-a.x, by = b.y-a.y;
        double cx = c.x-a.x, cy = c.y-a.y;
        double det = 2*(bx*cy - by*cx);
        if (Math.abs(det) < 1e-12) return null;
        double b2 = bx*bx + by*by, c2 = cx*cx + cy*cy;
        return new Point(a.x+(cy*b2-by*c2)/det, a.y+(bx*c2-cx*b2)/det);
    }
}
`,

  "circle-union": `
import java.util.*;
import static java.lang.Math.*;

class DiskUnion {
    record Disk(double x, double y, double r) {}
    record Span(double start, double end) {}

    static double integral(Disk a, double l, double r) {
        return a.r*a.r*(r-l) + a.r*a.x*(sin(r)-sin(l))
                             + a.r*a.y*(cos(l)-cos(r));
    }

    static double unionArea(Disk[] disks) {
        double full = 2*PI, eps = 1e-10, twice = 0;
        outer:
        for (int i = 0; i < disks.length; i++) {
            Disk a = disks[i];
            if (a.r <= 0) continue;
            List<Span> covered = new ArrayList<>();
            for (int j = 0; j < disks.length; j++) {
                Disk b = disks[j];
                if (j == i || b.r <= 0) continue;
                double dx = b.x-a.x, dy = b.y-a.y, d = hypot(dx, dy);
                if (d+a.r <= b.r+eps && (d > eps || b.r > a.r+eps || j < i))
                    continue outer;
                if (d <= eps || d >= a.r+b.r || d+b.r <= a.r) continue;
                double mid = atan2(dy, dx);
                double c = (a.r*a.r + d*d - b.r*b.r) / (2*a.r*d);
                double width = acos(max(-1, min(1, c)));
                double l = (mid-width+full) % full, r = l + 2*width;
                covered.add(new Span(l, min(full, r)));
                if (r > full) covered.add(new Span(0, r-full));
            }
            covered.sort(Comparator.comparingDouble(Span::start));
            double last = 0;
            for (Span span : covered) {
                if (last < span.start) twice += integral(a, last, span.start);
                last = max(last, span.end);
            }
            if (last < full) twice += integral(a, last, full);
        }
        return twice / 2;
    }
}
`,

  "pair-hash": `
import java.util.HashMap;

class GridCounter {
    record Cell(int row, int column) {}
    final HashMap<Cell, Integer> freq = new HashMap<>();

    void add(int row, int column) {
        freq.merge(new Cell(row, column), 1, Integer::sum);
    }

    int count(int row, int column) {
        return freq.getOrDefault(new Cell(row, column), 0);
    }
}
`,

  "salted-hash": `
import java.util.*;

class SaltedCounter {
    private static final long SALT = new Random().nextLong();

    static long mix(long key) {
        long x = key + SALT + 0x9e3779b97f4a7c15L;
        x = (x ^ (x >>> 30)) * 0xbf58476d1ce4e5b9L;
        x = (x ^ (x >>> 27)) * 0x94d049bb133111ebL;
        return x ^ (x >>> 31);
    }

    final Map<Long, Integer> counts = new HashMap<>();
    void add(long key) { counts.merge(mix(key), 1, Integer::sum); }
    int count(long key) { return counts.getOrDefault(mix(key), 0); }
}
`,

  "fast-io": `
import java.io.*;

class Main {
    static final BufferedInputStream in = new BufferedInputStream(System.in);

    static Integer readInt() throws IOException {
        int c;
        do { c = in.read(); } while (c >= 0 && c <= 32);
        if (c < 0) return null;
        boolean negative = c == '-';
        if (negative || c == '+') c = in.read();
        if (c < '0' || c > '9') throw new NumberFormatException();
        long x = 0;
        while (c >= '0' && c <= '9') {
            x = x*10 + c-'0';
            if (x > (negative ? 2147483648L : 2147483647L))
                throw new NumberFormatException("int overflow");
            c = in.read();
        }
        return (int)(negative ? -x : x);
    }

    public static void main(String[] args) throws IOException {
        Integer n = readInt();
        if (n != null) System.out.println(n);
    }
}
`,

  "circle-overlap": `
import java.util.List;
import static java.lang.Math.*;

class CircleOverlap {
    record Point(double x, double y) {}

    static double segment(double r, double x) {
        double c = max(-1, min(1, x/r));
        return r*r * (acos(c) - c*sqrt(1-c*c));
    }

    static double overlap(double r, double s, double d) {
        if (d >= r+s) return 0;
        if (d <= abs(r-s)) return PI * min(r,s) * min(r,s);
        double x = (d*d + r*r - s*s)/(2*d);
        return segment(r, x) + segment(s, d-x);
    }

    static List<Point> lineCircle(Point a, Point b, Point center, double radius) {
        double x = b.x-a.x, y = b.y-a.y, length = hypot(x, y);
        if (length == 0) return List.of();
        x /= length; y /= length;
        double t = (center.x-a.x)*x + (center.y-a.y)*y;
        double px = a.x+t*x, py = a.y+t*y;
        double d = hypot(px-center.x, py-center.y);
        if (d > radius+1e-10) return List.of();
        double h = sqrt(max(0, radius*radius-d*d));
        if (h < 1e-10) return List.of(new Point(px, py));
        return List.of(new Point(px-h*x, py-h*y), new Point(px+h*x, py+h*y));
    }
}
`,

  "disk-polygon": `
import java.util.*;
import static java.lang.Math.*;

class DiskPolygon {
    record Point(double x, double y) {
        Point sub(Point b) { return new Point(x-b.x, y-b.y); }
        Point shift(Point d, double t) { return new Point(x+t*d.x, y+t*d.y); }
        double dot(Point b) { return x*b.x + y*b.y; }
        double cross(Point b) { return x*b.y - y*b.x; }
    }

    static double area(Point[] polygon, Point center, double radius) {
        double sum = 0, r2 = radius * radius;
        for (int i = 0; i < polygon.length; i++) {
            Point a = polygon[i].sub(center);
            Point b = polygon[(i+1) % polygon.length].sub(center);
            Point d = b.sub(a);
            double A = d.dot(d), B = 2*a.dot(d), C = a.dot(a)-r2;
            if (A == 0) continue;
            List<Double> cuts = new ArrayList<>(List.of(0.0, 1.0));
            double disc = B*B - 4*A*C;
            if (disc >= 0) {
                for (int sign : new int[]{-1, 1}) {
                    double t = (-B + sign*sqrt(disc)) / (2*A);
                    if (0 < t && t < 1) cuts.add(t);
                }
            }
            Collections.sort(cuts);
            for (int j = 1; j < cuts.size(); j++) {
                double l = cuts.get(j-1), r = cuts.get(j);
                Point u = a.shift(d, l), v = a.shift(d, r);
                Point mid = a.shift(d, (l+r)/2);
                if (mid.dot(mid) < r2) sum += u.cross(v);
                else sum += r2 * atan2(u.cross(v), u.dot(v));
            }
        }
        return abs(sum) / 2;
    }
}
`,

  "range-min-add": `
class RangeExtreme {
    record Pair(long lo, long hi) {}
    final int n;
    final long[] lo, hi, lazy;

    RangeExtreme(int n) {
        this.n = n;
        lo = new long[4*n];
        hi = new long[4*n];
        lazy = new long[4*n];
    }

    void apply(int p, long d) {
        lo[p] += d;
        hi[p] += d;
        lazy[p] += d;
    }

    Pair walk(int p, int l, int r, int a, int b, long d) {
        if (b <= l || r <= a) return new Pair(Long.MAX_VALUE, Long.MIN_VALUE);
        if (a <= l && r <= b) {
            apply(p, d);
            return new Pair(lo[p], hi[p]);
        }
        apply(2*p, lazy[p]);
        apply(2*p+1, lazy[p]);
        lazy[p] = 0;
        int m = (l+r) >>> 1;
        Pair left = walk(2*p, l, m, a, b, d);
        Pair right = walk(2*p+1, m, r, a, b, d);
        lo[p] = Math.min(lo[2*p], lo[2*p+1]);
        hi[p] = Math.max(hi[2*p], hi[2*p+1]);
        return new Pair(Math.min(left.lo, right.lo), Math.max(left.hi, right.hi));
    }

    void add(int l, int r, long delta) {
        if (l < r) walk(1, 0, n, l, r, delta);
    }

    Pair query(int l, int r) {
        if (l >= r) throw new IllegalArgumentException("empty range");
        return walk(1, 0, n, l, r, 0);
    }
}
`,
};
