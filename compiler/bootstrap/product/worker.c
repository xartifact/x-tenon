// Private, single-client transport for the generated Tenon planner.
#define main plan_main
#include "plan.c"
#undef main

typedef struct { B graph, pack, declarations, edges; } Index;

static void release(Index *i) {
    free(i->graph.p);
    free(i->pack.p);
    free(i->declarations.p);
    free(i->edges.p);
    *i = (Index){0};
}

static B frame(void) {
    unsigned char h[4];
    if (fread(h,1,4,stdin)!=4) exit(3);
    U n = ((U)h[0]<<24) | ((U)h[1]<<16) | ((U)h[2]<<8) | h[3];
    if (n > 32*1024*1024) exit(3);
    B b = zeroes(n);
    if (fread(b.p,1,n,stdin)!=n) exit(3);
    return b;
}

static U prepare(Index *next, const Index *old) {
    next->graph = frame();
    next->pack = frame();
    U cap = ft0000004_plan_capacity(next->graph.n);
    next->declarations = zeroes(cap);
    next->edges = zeroes(cap);
    next->declarations.n = ft0000004_plan_declarations(next->graph,next->declarations);
    next->edges.n = ft0000004_plan_edges(next->graph,next->declarations,next->edges);
    if (next->edges.n==1) return 2;
    return ft0000004_plan_compare(next->graph,next->declarations,next->edges,next->pack,
                                  old->graph,old->declarations,old->edges,old->pack);
}

int main(void) {
    Index slots[2]={0};
    B state=zeroes(134);
    slots[0].declarations=zeroes(1);
    int op;
    while ((op=getchar())!=EOF) {
        U code=0;
        U active=ft0000004_plan_active(state);
        Index *candidate=&slots[1-active];
        if (op=='B') {
            B base=frame();
            if (base.n!=4) return 3;
            U revision=ft0000004_plan_begin(state,ft0000004_tree_get(base,0));
            free(base.p);
            if (!revision) code=1;
            else dprintf(1,"%llu\n",revision);
        } else if (op=='H') {
            B digest=frame();
            U mode=ft0000004_plan_snapshot(state,digest);
            free(digest.p);
            if (!mode) code=1;
            else dprintf(1,"%llu\n",mode);
        } else if (op=='P' && !candidate->graph.p) {
            code=prepare(candidate,&slots[active]);
            if (!code) code=ft0000004_plan_progress(state,2);
        } else if (op=='D' && candidate->graph.p) {
            B sets=frame();
            code=ft0000004_plan_difference(sets);
            if (!code) code=ft0000004_plan_progress(state,3);
            free(sets.p);
        } else if (op=='C') {
            code=ft0000004_plan_commit(state);
            if (!code) release(&slots[1-ft0000004_plan_active(state)]);
        } else if (op=='A') {
            ft0000004_plan_abort(state);
            release(candidate);
        } else return 3;
        if (dprintf(1,".%llu\n",code)<0) return 3;
    }
    release(&slots[0]);
    release(&slots[1]);
    free(state.p);
    return ferror(stdin)?3:0;
}
